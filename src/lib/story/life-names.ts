/** Chống trùng tên nhân vật giữa các truyện gần nhau của một bộ chuyện đời; hàm thuần. */
import { LIFE_NAME_HONORIFICS, LIFE_REPLACEMENT_GIVEN_NAMES } from "./constants/life-names.constant";

/** Nguồn lấy tên: tiêu đề và hồ sơ truyện đã lưu. */
export type LifeNameSource = {
  /** Tiêu đề truyện. */
  title: string;
  /** Hồ sơ truyện đã lưu (chỉ cần tên nhân vật). */
  storyBible?: { characters: ReadonlyArray<{ name: string }> } | null;
};

/** Kết quả đổi tên tất định trong hồ sơ. */
export type LifeNameFreshening<T> = {
  /** Hồ sơ sau khi đổi. */
  bible: T;
  /** Tên cũ → tên mới đã áp dụng. */
  renamed: Record<string, string>;
  /** Tên trùng nhưng không đổi được vì còn nằm trong tiêu đề/dàn ý. */
  unresolved: string[];
};

/** Dạng regex của danh xưng, chấp nhận chữ đầu hoa hoặc thường (không dùng cờ `i` vì sẽ làm `\\p{Lu}` khớp chữ thường). */
function honorificAlternative(honorific: string): string {
  const [first, ...rest] = honorific;
  const initials = `${first.toUpperCase()}${first}`;
  const tail = rest.join("");
  const alternative = `[${initials}]${tail}`;

  return alternative;
}

/** Danh xưng dạng tập để tra nhanh. */
const HONORIFIC_SET = new Set(LIFE_NAME_HONORIFICS);
/** Tên riêng viết hoa đứng sau danh xưng trong tiêu đề. */
const TITLE_NAME_PATTERN = new RegExp(`(?:^|[^\\p{L}])(?:${LIFE_NAME_HONORIFICS.map(honorificAlternative).join("|")})\\s+(\\p{Lu}\\p{Ll}+)`, "gu");

/** Tên riêng phải mở đầu bằng chữ hoa (loại "con trai", "người hàng xóm"). */
const PROPER_NAME_PATTERN = /^\p{Lu}/u;

/** Dạng chuẩn hoá Unicode dùng để so tên. */
const NAME_UNICODE_FORM = "NFC";

/** Các từ của tên sau khi bỏ danh xưng. */
function nameTokens(fullName: string): string[] {
  const normalized = fullName.normalize(NAME_UNICODE_FORM).trim();
  const tokens = normalized.split(/\s+/);

  return tokens.filter((token) => !HONORIFIC_SET.has(token.toLowerCase()));
}

/** Tên riêng (giữ chữ hoa) của một họ tên. */
function displayGivenName(fullName: string): string {
  const tokens = nameTokens(fullName);
  const last = tokens.at(-1) ?? "";

  return PROPER_NAME_PATTERN.test(last) ? last : "";
}

/** Khoá so sánh: tên riêng cuối cùng, chữ thường, bỏ danh xưng. */
export function lifeGivenName(fullName: string): string {
  const given = displayGivenName(fullName);

  return given.toLowerCase();
}

/** Tên riêng (giữ chữ hoa) của các nhân vật trong hồ sơ và của người đứng sau danh xưng trong tiêu đề. */
export function lifeStoryNames(source: LifeNameSource): string[] {
  const characters = source.storyBible?.characters ?? [];
  const fromBible = characters.map((character) => displayGivenName(character.name));
  const title = source.title.normalize(NAME_UNICODE_FORM);
  const fromTitle = [...title.matchAll(TITLE_NAME_PATTERN)].map((match) => match[1]);
  const names = [...fromBible, ...fromTitle].filter(Boolean);

  return [...new Set(names)];
}

/** Tên trong `names` trùng (theo tên riêng) với một tên trong `used`. */
export function lifeNameClashes(names: readonly string[], used: readonly string[]): string[] {
  const usedList = used.map(lifeGivenName).filter(Boolean);
  const usedKeys = new Set(usedList);

  return names.filter((name) => usedKeys.has(lifeGivenName(name)));
}

/** Thoát ký tự đặc biệt của regex. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Thay nguyên từ (không dính chữ cái hai bên) trong văn bản. */
function replaceWord(text: string, from: string, to: string): string {
  const pattern = new RegExp(`(?<!\\p{L})${escapeRegExp(from)}(?!\\p{L})`, "gu");

  return text.replace(pattern, to);
}

/**
 * Đổi tên nhân vật trong hồ sơ trùng `used` sang tên trong kho thay thế (chọn theo `seed`, bỏ tên đã dùng / đang có).
 * Tên còn xuất hiện trong `anchoredText` (tiêu đề + dàn ý) thì giữ nguyên và báo `unresolved` — đổi một phía sẽ lệch tiêu đề.
 */
export function freshenBibleNames<T extends { characters: ReadonlyArray<{ name: string }> }>(bible: T, used: readonly string[], anchoredText: string, seed: number): LifeNameFreshening<T> {
  const clashes = lifeNameClashes(lifeStoryNames({ title: "", storyBible: bible }), used);
  const present = lifeStoryNames({ title: "", storyBible: bible });
  const takenNames = [...used, ...present].map(lifeGivenName);
  const taken = new Set(takenNames);
  const pool = LIFE_REPLACEMENT_GIVEN_NAMES.filter((candidate) => !taken.has(lifeGivenName(candidate)) && !anchoredText.includes(candidate));
  const renamed: Record<string, string> = {};
  const unresolved: string[] = [];
  const anchored = anchoredText.normalize(NAME_UNICODE_FORM);
  let json = JSON.stringify(bible).normalize(NAME_UNICODE_FORM);

  for (const [index, clash] of clashes.entries()) {
    const isAnchored = replaceWord(anchored, clash, "") !== anchored;
    const replacement = pool[(seed + index) % Math.max(pool.length, 1)];
    if (isAnchored || !replacement) {
      unresolved.push(clash);
      continue;
    }

    json = replaceWord(json, clash, replacement);
    renamed[clash] = replacement;
  }

  return { bible: JSON.parse(json) as T, renamed, unresolved };
}
