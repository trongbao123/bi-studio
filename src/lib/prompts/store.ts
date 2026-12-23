import { createHash } from "node:crypto";
import { like } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import {
  PROMPT_CACHE_MS,
  PROMPT_DB_KEY_PREFIX,
  PROMPT_DB_LIKE_PATTERN,
  PROMPT_HASH_LENGTH,
  PROMPT_LOAD_RETRIES,
  PROMPT_RETRY_BASE_MS,
} from "./constants/prompt-pack.constant";
import { PromptPackError } from "./errors";
import { PROMPT_KEYS } from "./registry";
import { RETIRED_PROMPT_KEYS } from "./constants/prompt-pack.constant";
import { PromptKind } from "./enums/PromptKind.enum";
import type { PromptSpec } from "./registry/spec";
import { placeholderNames, renderTemplate, type PromptVars } from "./render";

export { PromptPackError } from "./errors";

/** Giá trị một khoá trong DB/file private. */
export type PromptValue = { t: string } | { list: string[] };

/** Pack theo tên khoá không có tiền tố `prompt:`. */
export type PromptEntries = Readonly<Record<string, PromptValue>>;

/** Một dòng `app_settings` đọc từ DB. */
export type PromptRow = {
  /** Khoá `app_settings`, gồm tiền tố `prompt:`. */
  key: string;
  /** Giá trị jsonb thô, chưa kiểm. */
  value: unknown;
};

/** Tùy chọn nạp pack; mọi trường đều có giá trị mặc định cho đường chạy thật. */
export type LoadPromptPackOptions = {
  /** Bỏ qua bộ nhớ, đọc lại DB. */
  fresh?: boolean;
  /** Tuổi tối đa của pack trong bộ nhớ (ms); bỏ trống = giữ suốt tiến trình (pipeline). */
  maxAgeMs?: number;
  /** Bảng khoá thay cho registry thật (test). */
  registry?: Readonly<Record<string, PromptSpec>>;
  /** Hàm đọc dòng `prompt:*` thay cho truy vấn DB (test). */
  fetchRows?: () => Promise<PromptRow[]>;
  /** Hàm chờ thay cho setTimeout (test). */
  sleep?: (ms: number) => Promise<void>;
};

/** Thông tin pack đã nạp, dùng cho log phiên bản (không có nội dung). */
export type PromptPackInfo = {
  /** sha256 8 ký tự của toàn pack. */
  hash: string;
  /** Số khoá đã nạp. */
  keys: number;
};

/** Pack đã kiểm đủ khoá, kèm registry dùng để kiểm và mốc nạp. */
type LoadedPack = {
  /** Giá trị theo tên khoá. */
  entries: Map<string, PromptValue>;
  /** Registry đã dùng để kiểm pack này. */
  specs: Readonly<Record<string, PromptSpec>>;
  /** Mốc nạp (ms epoch). */
  loadedAt: number;
  /** Hash + số khoá cho log. */
  info: PromptPackInfo;
  rejected: ReadonlySet<string>;
};

/** Pack đang dùng của tiến trình; chưa nạp thì undefined. */
let current: LoadedPack | undefined;

/** Lượt nạp đang chạy; request đồng thời dùng chung thay vì đọc DB nhiều lần. */
let inflight: Promise<PromptPackInfo> | undefined;

/** Giá trị là template `{ t: string }`. */
function isTextValue(value: unknown): value is { t: string } {
  return typeof value === "object" && value !== null && typeof (value as { t?: unknown }).t === "string";
}

/** Giá trị là danh sách `{ list: string[] }`. */
function isListValue(value: unknown): value is { list: string[] } {
  const list = (value as { list?: unknown } | null)?.list;

  return Array.isArray(list) && list.every(item => typeof item === "string");
}

/** Hai danh sách tên có cùng phần tử, không xét thứ tự. */
function sameNames(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every(name => right.includes(name));
}

/** Giá trị đúng loại và đúng bộ biến theo spec. */
function isValidFor(spec: PromptSpec, value: unknown): value is PromptValue {
  if (spec.kind === PromptKind.List) {
    return isListValue(value) && !(spec.nonEmpty && value.list.length === 0);
  }


  return isTextValue(value) && sameNames(placeholderNames(value.t), spec.vars);
}

/** sha256 rút gọn của pack, ổn định theo thứ tự khoá. */
function hashEntries(entries: ReadonlyMap<string, PromptValue>): string {
  const sorted = [...entries.entries()].sort(([left], [right]) => (left < right ? -1 : 1));

  return createHash("sha256").update(JSON.stringify(sorted)).digest("hex").slice(0, PROMPT_HASH_LENGTH);
}

/** Kiểm pack thô theo registry; gom mọi khoá thiếu/sai vào một lỗi. */
function buildPack(raw: ReadonlyMap<string, unknown>, specs: Readonly<Record<string, PromptSpec>>): LoadedPack {
  const missing: string[] = [];
  const invalid: string[] = [];
  const entries = new Map<string, PromptValue>();
  for (const [key, spec] of Object.entries(specs)) {
    const stored = raw.get(key);
    if (isValidFor(spec, stored)) {
      entries.set(key, stored);
    } else if (!spec.optional) {
      const bucket = raw.has(key) ? invalid : missing;
      bucket.push(key);
    }
  }
  if (missing.length || invalid.length) {
    const parts = [missing.length ? `thiếu khoá: ${missing.join(", ")}` : "", invalid.length ? `sai loại/biến: ${invalid.join(", ")}` : ""];
    throw new PromptPackError(`Kho prompt không hợp lệ — ${parts.filter(Boolean).join("; ")}`, { missing, invalid });
  }
  const info = { hash: hashEntries(entries), keys: entries.size };
  const unusable = Object.keys(specs).filter((key) => raw.has(key) && !entries.has(key));
  const rejected = new Set(unusable);

  return { entries, specs, loadedAt: Date.now(), info, rejected };
}

/** Dòng DB thành Map theo tên khoá bỏ tiền tố `prompt:`. */
function rowsToRaw(rows: readonly PromptRow[]): Map<string, unknown> {
  const raw = new Map<string, unknown>();
  for (const row of rows) {
    if (row.key.startsWith(PROMPT_DB_KEY_PREFIX)) raw.set(row.key.slice(PROMPT_DB_KEY_PREFIX.length), row.value);
  }

  return raw;
}

/** Một truy vấn lấy mọi dòng `prompt:%`. */
async function fetchRowsFromDb(): Promise<PromptRow[]> {
  return db().select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(like(appSettings.key, PROMPT_DB_LIKE_PATTERN));
}

/** Chờ ms mili giây. */
function sleepMs(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** Đọc dòng kèm thử lại backoff khi DB lỗi. */
async function fetchRowsRetrying(fetchRows: () => Promise<PromptRow[]>, sleep: (ms: number) => Promise<void>): Promise<PromptRow[]> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= PROMPT_LOAD_RETRIES; attempt += 1) {
    const backoffMs = PROMPT_RETRY_BASE_MS * 2 ** (attempt - 1);
    if (attempt > 0) await sleep(backoffMs);

    try {
      return await fetchRows();
    } catch (error) {
      lastError = error;
    }
  }
  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  throw new PromptPackError(`PromptPackError: DB unreachable sau ${PROMPT_LOAD_RETRIES + 1} lần đọc kho prompt (${reason})`);
}

/** Pack trong bộ nhớ còn dùng được theo tuỳ chọn. */
function isFresh(pack: LoadedPack, options: LoadPromptPackOptions): boolean {
  if (options.fresh) return false;
  if (options.maxAgeMs === undefined) return true;

  return Date.now() - pack.loadedAt < options.maxAgeMs;
}

/**
 * Nạp pack từ DB (một truy vấn `prompt:%`), kiểm đủ khoá registry; thiếu/sai ném `PromptPackError` trước khi gọi AI.
 * Pipeline gọi một lần ở đầu tiến trình; Next truyền `maxAgeMs: PROMPT_CACHE_MS`.
 */
export async function loadPromptPack(options: LoadPromptPackOptions = {}): Promise<PromptPackInfo> {
  if (current && isFresh(current, options)) return current.info;
  if (inflight && !options.fresh) return inflight;

  const loading = refreshPack(options).finally(() => {
    inflight = undefined;
  });
  inflight = loading;

  return loading;
}

/** Đọc DB và dựng pack mới; hết hạn mà DB lỗi (không phải `fresh`) thì giữ pack cũ để server không chết theo DB. */
async function refreshPack(options: LoadPromptPackOptions): Promise<PromptPackInfo> {
  const fetchRows = options.fetchRows ?? fetchRowsFromDb;
  const sleep = options.sleep ?? sleepMs;
  const registry = options.registry ?? PROMPT_KEYS;
  const previous = current;
  try {
    const rows = await fetchRowsRetrying(fetchRows, sleep);
    current = buildPack(rowsToRaw(rows), registry);
  } catch (error) {
    const canUseStale = previous && !options.fresh && error instanceof PromptPackError && !error.missing.length && !error.invalid.length;
    if (!canUseStale) throw error;

    console.warn("prompts: DB lỗi khi làm mới, dùng pack cũ");

    return previous.info;
  }
  console.log(`prompts pack=${current.info.hash} keys=${current.info.keys}`);

  return current.info;
}

/** Phía server Next: nạp hoặc làm mới pack theo TTL `PROMPT_CACHE_MS`; gọi ở đầu server action/route/page cần prompt. */
export async function ensurePromptPack(options: LoadPromptPackOptions = {}): Promise<PromptPackInfo> {
  const info = await loadPromptPack({ maxAgeMs: PROMPT_CACHE_MS, ...options });

  return info;
}

/** Khoá trong `entries` không thuộc registry hoặc sai loại/biến (dùng khi seed, không đòi đủ khoá). */
export function invalidPromptKeys(entries: PromptEntries, registry: Readonly<Record<string, PromptSpec>> = PROMPT_KEYS): string[] {
  const rejected = Object.entries(entries).filter(([key, value]) => !RETIRED_PROMPT_KEYS.has(key) && (!(key in registry) || !isValidFor(registry[key], value)));
  const names = rejected.map(([key]) => key);

  return names;
}

function loadedPack(): LoadedPack {
  if (!current) {
    throw new PromptPackError("Kho prompt chưa nạp: gọi loadPromptPack() ở đầu tiến trình");
  }

  return current;
}

/** Trong `keys`, những khoá kho không có; chưa nạp pack thì ném lỗi. */
export function absentPromptKeys(keys: readonly string[]): string[] {
  const { entries, rejected } = loadedPack();

  return keys.filter((key) => !entries.has(key) && !rejected.has(key));
}

/** Trong `keys`, những khoá kho có nhưng sai loại hoặc sai biến. */
export function rejectedPromptKeys(keys: readonly string[]): string[] {
  const { rejected } = loadedPack();

  return keys.filter((key) => rejected.has(key));
}

/** Cài pack từ bộ nhớ (test fixture, script golden); kiểm như `loadPromptPack`. */
export function installPromptPack(entries: PromptEntries, registry: Readonly<Record<string, PromptSpec>> = PROMPT_KEYS): PromptPackInfo {
  current = buildPack(new Map(Object.entries(entries)), registry);

  return current.info;
}

/** Bỏ pack đang cài (test). */
export function clearPromptPack(): void {
  current = undefined;
  inflight = undefined;
}

/** Giá trị + spec của khoá; chưa nạp hoặc khoá lạ thì ném lỗi. */
function entryOf(key: string): { value: PromptValue; spec: PromptSpec } {
  if (!current) throw new PromptPackError(`Kho prompt chưa nạp (khoá ${key}): gọi loadPromptPack() ở đầu tiến trình`);

  const stored = current.entries.get(key);
  const spec = current.specs[key];
  if (!stored || !spec) throw new PromptPackError(`Khoá prompt không có trong registry/pack: ${key}`, { missing: [key] });

  return { value: stored, spec };
}

/** Template đã render với biến; thiếu biến hoặc khoá không phải template thì ném lỗi. */
export function promptText(key: string, vars: PromptVars = {}): string {
  const { value, spec } = entryOf(key);
  if (!("t" in value)) throw new PromptPackError(`Khoá ${key} là danh sách, không phải template`, { invalid: [key] });


  return renderTemplate(value.t, vars, spec.vars);
}

/** Nội dung thô của khoá (chưa thay biến), để soi câu chữ trong kho. */
export function promptSource(key: string): string {
  const { value } = entryOf(key);

  const source = "t" in value ? value.t : value.list.join("\n");

  return source;
}

/** Bản sao danh sách chuỗi của khoá. */
export function promptList(key: string): string[] {
  const { value } = entryOf(key);
  if (!("list" in value)) throw new PromptPackError(`Khoá ${key} là template, không phải danh sách`, { invalid: [key] });


  return [...value.list];
}
