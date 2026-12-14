import type { Chapter } from "@/db/schema";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";
import { clampLifeThumbText, lifeThumbTextProblems, type LifeThumbTextMeta } from "./life-thumb";
import { titleHook } from "./life-title";

/** Dạng chuẩn hoá Unicode dùng khi so khớp chữ tiếng Việt (dấu có thể ở dạng dựng sẵn hoặc tổ hợp). */
export const UNICODE_FORM = "NFC";

/** Đầu dòng ghi cảnh căng nhất mà tiêu đề hứa (1 câu) trong dàn ý. */
export const LIFE_PROMISE_LINE_LABEL = "Lời hứa";

/** Đầu dòng ghi chữ thumbnail (2–4 từ IN HOA) trong dàn ý. */
export const LIFE_THUMB_LINE_LABEL = "Chữ thumbnail";

/**
 * Lời hứa đã khoá của một truyện chuyện đời — nguồn duy nhất cho writer, cổng mở đầu, render và thumbnail (chủ kênh 14/12/2026).
 */
export type LifePromise = {
  /** Tiêu đề video đã khoá (`chapters.title`). */
  title: string;
  /** Cảnh căng nhất tiêu đề hứa; dàn ý cũ thiếu dòng "Lời hứa" thì bằng tiêu đề. */
  scene: string;
  /** Chữ thumbnail đã chốt ở dàn ý; null khi dàn ý chưa có. */
  thumbText: string | null;
  /** Vai vế rút từ tiêu đề và cảnh. */
  roles: string[];
};

/** Dấu ngăn khoá và giá trị trong một mục của danh sách vai vế dạng ánh xạ. */
const ROLE_ENTRY_SEPARATOR = "=";

/** Dấu ngăn các cách gọi tắt trong một mục `vai=tắt1|tắt2`. */
const ROLE_SHORT_SEPARATOR = "|";

/** Vai vế ghép 2 từ — dò TRƯỚC vai đơn để "mẹ chồng" không bị đếm thành "mẹ" + "chồng". */
function compoundRoleSet(): ReadonlySet<string> {
  return new Set(promptList(LifePromptKey.RoleCompound));
}

/** Vai vế đơn. */
function singleRoleSet(): ReadonlySet<string> {
  return new Set(promptList(LifePromptKey.RoleSingle));
}

/** Cách gọi khác của cùng một vai, quy về dạng chuẩn trước khi so (cách gọi khác → vai chuẩn). */
function roleSynonyms(): Readonly<Record<string, string>> {
  const entries = promptList(LifePromptKey.RoleSynonyms).map((item) => item.split(ROLE_ENTRY_SEPARATOR));

  return Object.fromEntries(entries);
}

/** Cách gọi tắt chính đáng của vai ghép (vai ghép → các cách gọi tắt). */
function roleShortForms(): Readonly<Record<string, readonly string[]>> {
  const entryOf = (item: string): readonly [string, string[]] => {
    const [role, shorts] = item.split(ROLE_ENTRY_SEPARATOR);

    const forms = shorts.split(ROLE_SHORT_SEPARATOR);

    return [role, forms];
  };
  const entries = promptList(LifePromptKey.RoleShortForms).map(entryOf);
  const forms = Object.fromEntries(entries);

  return forms;
}

/** Từ ghép chứa từ trùng vai vế nhưng không chỉ người — bỏ qua cả cặp. */
function nonRolePairSet(): ReadonlySet<string> {
  return new Set(promptList(LifePromptKey.RoleNonPairs));
}

/** Số từ của một vai vế ghép. */
const COMPOUND_WORDS = 2;

/** Ký tự không phải chữ/số/khoảng trắng — thay bằng khoảng trắng trước khi tách từ. */
const NON_WORD_CHARS = /[^\p{L}\p{N}\s]/gu;

/** Gạch đầu dòng và khoảng trắng đứng trước nhãn của một dòng dàn ý. */
const LINE_BULLET_PREFIX = /^[\s\-•*]+/;

/** Dấu ngăn nhãn khỏi giá trị trong dòng dàn ý. */
const LABEL_SEPARATOR = ":";

/** Tách chuỗi thành các từ chữ thường đã chuẩn hoá. */
function wordsOf(text: string): string[] {
  const cleaned = text.normalize(UNICODE_FORM).toLowerCase().replace(NON_WORD_CHARS, " ");

  const words = cleaned.split(/\s+/).filter(Boolean);

  return words;
}

/** Vai vế (không trùng, theo thứ tự xuất hiện) trong một chuỗi; vai ghép được dò trước nên không bị tách. */
export function promiseRoles(text: string): string[] {
  const synonyms = roleSynonyms();
  const compoundSet = compoundRoleSet();
  const singleSet = singleRoleSet();
  const nonRolePairs = nonRolePairSet();
  const words = wordsOf(text).map((word) => synonyms[word] ?? word);
  const roles: string[] = [];
  let index = 0;
  while (index < words.length) {
    const pair = words.slice(index, index + COMPOUND_WORDS).join(" ");
    if (nonRolePairs.has(pair)) {
      index += COMPOUND_WORDS;
      continue;
    }

    const isCompound = compoundSet.has(pair);
    const role = isCompound ? pair : words[index];
    if (isCompound || singleSet.has(role)) {
      roles.push(role);
    }
    index += isCompound ? COMPOUND_WORDS : 1;
  }

  const distinctRoles = [...new Set(roles)];

  return distinctRoles;
}

/** Giá trị của dòng `<nhãn>: …` trong dàn ý (không phân biệt hoa thường, bỏ gạch đầu dòng); null nếu thiếu hoặc rỗng. */
function labelledValue(outline: string, label: string): string | null {
  const prefix = `${label.normalize(UNICODE_FORM).toLowerCase()}${LABEL_SEPARATOR}`;
  for (const line of outline.normalize(UNICODE_FORM).split("\n")) {
    const body = line.replace(LINE_BULLET_PREFIX, "");
    if (body.toLowerCase().startsWith(prefix)) {
      return body.slice(prefix.length).trim() || null;
    }
  }

  return null;
}

/** Lời hứa đã khoá của chương: tiêu đề video + 2 dòng có nhãn trong dàn ý; thiếu dòng thì lùi về tiêu đề (không chặn truyện cũ). */
export function lifePromiseOf(chapter: Pick<Chapter, "title" | "outline">): LifePromise {
  const title = chapter.title.trim();
  const scene = labelledValue(chapter.outline, LIFE_PROMISE_LINE_LABEL) ?? title;
  const thumbText = labelledValue(chapter.outline, LIFE_THUMB_LINE_LABEL);
  const roles = promiseRoles(`${title} ${scene}`);

  return { title, scene, thumbText, roles };
}

/** Vai `role` thuộc lời hứa: đúng vai đó, hoặc là cách gọi tắt của một vai ghép có trong lời hứa. */
function roleInPromise(role: string, promiseRoleList: readonly string[]): boolean {
  const shortForms = roleShortForms();

  return promiseRoleList.some((owned) => owned === role || Boolean(shortForms[owned]?.includes(role)));
}

/** Chữ thumbnail chỉ nhắc vai vế có trong lời hứa. Chữ không nhắc vai nào, hoặc lời hứa không có vai nào để đối chiếu, thì không kết luận lệch. */
export function thumbKeepsPromise(text: string, promise: Pick<LifePromise, "roles">): boolean {
  if (!promise.roles.length) {
    return true;
  }

  return promiseRoles(text).every((role) => roleInPromise(role, promise.roles));
}

/** Dàn ý sau khi kiểm lời hứa (cảnh báo, không loại dàn ý). */
export type LockedOutline = {
  /** Dàn ý đã bỏ dòng chữ thumbnail sai (nếu có). */
  outline: string;
  /** Lý do từng điểm thiếu/sai. */
  warnings: string[];
};

/** Dòng dàn ý mang nhãn `label` (không phân biệt hoa thường, bỏ gạch đầu dòng). */
function isLabelledLine(line: string, label: string): boolean {
  const prefix = `${label.normalize(UNICODE_FORM).toLowerCase()}${LABEL_SEPARATOR}`;

  return line.normalize(UNICODE_FORM).replace(LINE_BULLET_PREFIX, "").toLowerCase().startsWith(prefix);
}

/** Bỏ mọi dòng mang nhãn `label` khỏi dàn ý. */
function withoutLabelledLine(outline: string, label: string): string {
  const kept = outline.split("\n").filter((line) => !isLabelledLine(line, label));

  return kept.join("\n");
}

/** Lý do chữ thumbnail không dùng được (trái luật độ dài/khối hoặc nhắc vai vế ngoài lời hứa); rỗng = dùng được. */
function thumbRejections(thumbText: string, promise: LifePromise): string[] {
  const rejections = lifeThumbTextProblems(thumbText).map((problem) => `chữ thumbnail "${thumbText}": ${problem}`);
  if (!thumbKeepsPromise(thumbText, promise)) {
    rejections.push(`chữ thumbnail "${thumbText}" nhắc vai vế ngoài lời hứa của tiêu đề (${promise.roles.join(", ")})`);
  }

  return rejections;
}

/**
 * Kiểm dàn ý mới sinh (AC-1): thiếu dòng "Lời hứa"/"Chữ thumbnail" hoặc chữ thumbnail lệch vai vế → cảnh báo; chữ thumbnail sai thì BỎ dòng
 * đó (render sẽ lùi về chữ do meta sinh), dàn ý vẫn được giữ.
 */
export function lockPromiseOutline(draft: Pick<Chapter, "title" | "outline">): LockedOutline {
  const promise = lifePromiseOf(draft);
  const warnings: string[] = [];
  if (!labelledValue(draft.outline, LIFE_PROMISE_LINE_LABEL)) {
    warnings.push(`dàn ý thiếu dòng "${LIFE_PROMISE_LINE_LABEL}:" — lùi về tiêu đề`);
  }
  if (!promise.thumbText) {
    warnings.push(`dàn ý thiếu dòng "${LIFE_THUMB_LINE_LABEL}:"`);

    return { outline: draft.outline, warnings };
  }
  const rejections = thumbRejections(promise.thumbText, promise);
  if (!rejections.length) {
    return { outline: draft.outline, warnings };
  }

  return { outline: withoutLabelledLine(draft.outline, LIFE_THUMB_LINE_LABEL), warnings: [...warnings, ...rejections] };
}

/** Chữ thumbnail của từng phương án trong meta AI (B bắt buộc, A/C có thể thiếu ở meta cũ). */
type PromiseThumbMeta = LifeThumbTextMeta;

/** Chữ thumbnail trong meta nhắc vai vế ngoài lời hứa (vd "MẸ ÉP TÁI HỢP" cho truyện vợ–chồng); rỗng = mọi chữ đúng lời hứa. */
export function offPromiseThumbTexts(meta: PromiseThumbMeta, promise: Pick<LifePromise, "roles">): string[] {
  const texts = [meta.thumbnailText, meta.thumbnailTextConfront, meta.thumbnailTextReversal];
  const present = texts.filter((text): text is string => Boolean(text));

  return present.filter((text) => !thumbKeepsPromise(text, promise));
}

/** Chữ thumbnail dự phòng khi meta AI không có chữ nào đúng lời hứa: chữ đã chốt ở dàn ý, không có thì phần đầu tiêu đề (cùng cặp vai). */
function promiseFallbackThumbText(promise: LifePromise): string {
  const source = promise.thumbText ?? titleHook(promise.title);

  return clampLifeThumbText(source);
}

/**
 * Giữ chữ thumbnail đúng lời hứa (AC-7): phương án lệch vai vế bị thay bằng phương án đúng còn lại; không còn phương án đúng thì dùng
 * `promise.thumbText`, không có nữa thì `clampLifeThumbText(titleHook(title))`. Phương án thiếu (meta cũ) vẫn thiếu.
 */
export function keepPromiseThumbTexts<T extends PromiseThumbMeta>(meta: T, promise: LifePromise): T {
  const isOnPromise = (text: string | undefined): text is string => Boolean(text) && thumbKeepsPromise(text as string, promise);
  const survivors = [meta.thumbnailText, meta.thumbnailTextConfront, meta.thumbnailTextReversal].filter(isOnPromise);
  const replacement = survivors[0] ?? promiseFallbackThumbText(promise);
  const keep = (text: string): string => (isOnPromise(text) ? text : replacement);
  const confront = meta.thumbnailTextConfront ? { thumbnailTextConfront: keep(meta.thumbnailTextConfront) } : {};
  const reversal = meta.thumbnailTextReversal ? { thumbnailTextReversal: keep(meta.thumbnailTextReversal) } : {};

  return { ...meta, thumbnailText: keep(meta.thumbnailText), ...confront, ...reversal };
}

/** Tiêu đề khối lời hứa trong prompt (writer, meta, thumbnail). */
export const LIFE_PROMISE_BLOCK_HEADING = "LỜI HỨA ĐÃ KHOÁ";

/** Khối prompt "LỜI HỨA ĐÃ KHOÁ": tiêu đề, cảnh, vai vế và chữ thumbnail đã chốt — dùng chung để mọi nơi hiểu cùng một lời hứa. */
export function lifePromiseBlock(promise: LifePromise): string {
  const rolesText = promise.roles.join(", ") || "(không rõ)";
  const lines = [
    promptText(LifePromptKey.PromiseBlockHead, { heading: LIFE_PROMISE_BLOCK_HEADING }),
    promptText(LifePromptKey.PromiseBlockTitle, { title: promise.title }),
    promptText(LifePromptKey.PromiseBlockScene, { scene: promise.scene }),
    promptText(LifePromptKey.PromiseBlockRoles, { roles: rolesText }),
  ];
  if (promise.thumbText) {
    lines.push(promptText(LifePromptKey.PromiseBlockThumb, { thumbLabel: LIFE_THUMB_LINE_LABEL, thumbText: promise.thumbText }));
  }

  return lines.join("\n");
}
