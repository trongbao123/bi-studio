import type { SceneMatrixSnapshot } from "@/lib/crew/scene-matrix";
import { SectionState } from "./enums/SectionState.enum";
import type { NodeId, StepState } from "./model";

/** Tiến độ pipeline ghi vào `videos.progress` — dùng chung cho pipeline (ghi) và màn flow (đọc). */
export type Part = { done: number; total: number };
export type StepProgress = {
  state: StepState;
  startedAt?: string;
  finishedAt?: string;
  /** Lần `tick` gần nhất (ISO) — tick không chữ không ghi log nên cần mốc riêng để biết bước còn nhích. Progress cũ không có trường này. */
  tickAt?: string;
  long?: Part;
  short?: Part;
  model?: string;
  error?: string;
  /** Short lỗi/bỏ qua — chỉ cảnh báo, bước vẫn xong. */
  warning?: string;
  log: { at: string; text: string }[];
};
export type Scene = { i: number; start: number; end: number; text: string; prompt: string; action: boolean; file?: string };
/** Giai đoạn của bước clip động (Kaggle) — màn flow hiện chữ tương ứng. */
export type I2vStage = "upload" | "queued" | "running" | "download" | "done";
/** Một clip động: ảnh gốc (cảnh `scene`, file `long-img-N.jpg`), prompt chuyển động, thời gian GPU, file mp4 khi đã có. */
export type I2vClip = { scene: number; motion: string; seconds?: number; file?: string; ok?: boolean };
export type I2vProgress = { stage?: I2vStage; model?: string; gpu?: string; gpuMinutes?: number; kernelUrl?: string; clips: I2vClip[] };

const I2V_STAGE_TEXT: Record<I2vStage, string> = {
  upload: "đang đẩy lên Kaggle",
  queued: "chờ GPU Kaggle",
  running: "đang chạy trên GPU",
  download: "đang tải clip về",
  done: "xong",
};

/** Dòng trạng thái ngắn của thẻ Clip động: "đang chạy trên GPU (2/6 clip)". */
export function i2vSubtitle(state: StepState, stage: I2vStage | undefined, done: number, total: number): string {
  if (state === "error") return "lỗi → dùng ảnh tĩnh";
  if (state === "skip") return "bỏ qua";
  if (state === "wait") return "chờ";
  if (state === "done") return total ? `xong (${done}/${total} clip)` : "xong";
  const text = I2V_STAGE_TEXT[stage ?? "upload"];
  return total && stage === "running" ? `${text} (${done}/${total} clip)` : text;
}

/** Kernel Kaggle đang tạo clip cho thanh trên cùng: "x/y clip" + giai đoạn; không chạy thì null. */
export type KaggleNow = { done: number; total: number; stage: I2vStage };

export function kaggleNow(p: VideoProgress | null | undefined): KaggleNow | null {
  const step = p?.steps.i2v;
  if (step?.state !== "run") return null;
  const clips = p?.i2v?.clips ?? [];
  return { done: clips.filter((c) => c.ok).length, total: step.long?.total ?? clips.length, stage: p?.i2v?.stage ?? "upload" };
}

/** Một đoạn radio đã hoặc đang ghép. */
export interface RenderSection {
  /** Chỉ số đoạn, từ 0. */
  i: number;
  /** Giây bắt đầu trên trục video. */
  start: number;
  /** Giây kết thúc trên trục video. */
  end: number;
  /** Trạng thái ghép. */
  state: SectionState;
  /** Mốc bắt đầu ghép (ISO). */
  startedAt: string;
  /** Mốc ghép xong hoặc lỗi (ISO). */
  finishedAt?: string;
  /** Tên clip xem trước trên release. */
  file?: string;
  /** Id asset của clip xem trước. */
  assetId?: number;
}
/** Các đoạn của một lượt ghép radio. */
export interface RenderSections {
  /** Tổng số đoạn của lượt. */
  total: number;
  /** Các đoạn đã bắt đầu. */
  items: RenderSection[];
}

export type VideoProgress = {
  steps: Partial<Record<NodeId, StepProgress>>;
  scenes?: { long: Scene[]; short: Scene[] };
  sceneMatrix?: SceneMatrixSnapshot;
  /** Prompt đã gửi AI (cắt ngắn) để xem lại trong inspector. */
  prompts?: { meta?: string; scenes?: string };
  /** Clip động (Kaggle) của video chương nội bộ. */
  i2v?: I2vProgress;
  /** Các đoạn ghép của lượt radio đang chạy. */
  sections?: RenderSections;
  /** Số giây lời đọc của lượt này, ghi ngay khi đọc xong. */
  narrationSeconds?: number;
};

export const LOG_KEEP = 30;

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const arrayOf = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

function normalizeLog(raw: unknown): StepProgress["log"] {
  return arrayOf(raw).filter(
    (l): l is { at: string; text: string } => isRecord(l) && typeof l.at === "string" && typeof l.text === "string",
  );
}

const SECTION_STATES: readonly unknown[] = Object.values(SectionState);

function sectionOf(raw: unknown): RenderSection[] {
  if (!isRecord(raw)) return [];

  const { i, start, end, state, startedAt, finishedAt, file, assetId } = raw;
  const isPlaced = Number.isInteger(i) && Number.isFinite(start) && Number.isFinite(end);
  const isKnown = SECTION_STATES.includes(state) && typeof startedAt === "string";
  const isUsable = isPlaced && isKnown;
  if (!isUsable) return [];

  const section = { i, start, end, state, startedAt } as RenderSection;
  if (typeof finishedAt === "string") section.finishedAt = finishedAt;
  if (typeof file === "string") section.file = file;
  if (Number.isInteger(assetId)) section.assetId = assetId as number;

  return [section];
}

function normalizeSections(raw: unknown): RenderSections | undefined {
  if (!isRecord(raw)) return undefined;

  const { total } = raw;
  if (!Number.isInteger(total) || (total as number) < 1) return undefined;

  const items = arrayOf(raw.items).flatMap(sectionOf);

  return { total: total as number, items };
}

/**
 * Chuẩn hoá `videos.progress` đọc từ DB về đúng `VideoProgress`: jsonb ghi tay/ghi bởi pipeline cũ có thể thiếu
 * hoặc sai kiểu (steps null, log {} …) và làm UI nổ "e is not iterable". Gọi ở ranh giới dữ liệu, không rải `?? []`.
 */
export function normalizeProgress(raw: unknown): VideoProgress {
  const src = isRecord(raw) ? raw : {};
  const steps: VideoProgress["steps"] = {};
  if (isRecord(src.steps)) {
    for (const [id, step] of Object.entries(src.steps)) {
      if (isRecord(step)) steps[id as NodeId] = { ...(step as StepProgress), log: normalizeLog(step.log) };
    }
  }
  const out: VideoProgress = { steps };
  if (isRecord(src.scenes)) out.scenes = { long: arrayOf(src.scenes.long) as Scene[], short: arrayOf(src.scenes.short) as Scene[] };
  if (isRecord(src.prompts)) out.prompts = src.prompts as VideoProgress["prompts"];
  if (isRecord(src.i2v)) out.i2v = { ...(src.i2v as I2vProgress), clips: arrayOf(src.i2v.clips) as I2vClip[] };
  const sections = normalizeSections(src.sections);
  if (sections) out.sections = sections;
  if (typeof src.narrationSeconds === "number" && src.narrationSeconds > 0) out.narrationSeconds = src.narrationSeconds;
  return out;
}

/** Chuẩn hoá các mảng trong `videos.meta` mà UI lặp qua (tags, seo.*, compilation.videoIds); meta null giữ null. */
export function normalizeMeta<M extends object | null>(raw: M): M {
  if (!isRecord(raw)) return raw;
  const meta: Record<string, unknown> = { ...raw };
  // Meta dở (vd video lịch sử ghi historyCredits trước khi có tiêu đề — #10000, 1/12/2026): trường chữ thiếu → "".
  // Không có bước này thì chấm SEO làm `[...title]` với undefined → "e is not iterable", vỡ cả màn flow.
  for (const k of ["title", "description", "shortTitle", "shortDescription"]) if (typeof meta[k] !== "string") meta[k] = "";
  meta.tags = arrayOf(meta.tags).filter((t) => typeof t === "string");
  if (isRecord(meta.seo)) {
    const seo: Record<string, unknown> = { ...meta.seo };
    if ("titleOptions" in seo) seo.titleOptions = arrayOf(seo.titleOptions).filter((o) => isRecord(o) && typeof o.title === "string");
    if ("keywords" in seo) seo.keywords = arrayOf(seo.keywords);
    meta.seo = seo;
  }
  if (isRecord(meta.compilation)) meta.compilation = { ...meta.compilation, videoIds: arrayOf(meta.compilation.videoIds) };
  return meta as M;
}

/** Meta đã đủ để chấm SEO (có tiêu đề). Meta dở (chỉ có ghi công…) → chưa chấm. */
export const hasSeoMeta = (m: { title?: unknown } | null | undefined): boolean => typeof m?.title === "string" && m.title.trim().length > 0;
