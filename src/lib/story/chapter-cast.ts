import { ChapterCastSource } from "./enums/ChapterCastSource.enum";
import { ChapterCastTrait } from "./enums/ChapterCastTrait.enum";
import { lifeStoryNames } from "./life-names";

/** Nhân vật trong hồ sơ truyện, chỉ những trường trang chương dùng. */
export interface CastCharacter {
  /** Tên nhân vật. */
  name: string;
  /** Vai của nhân vật. */
  role: string;
  /** Điều nhân vật muốn. */
  want: string;
  /** Điều nhân vật thật sự cần. */
  need: string;
  /** Điều nhân vật sợ. */
  fear: string;
  /** Điểm yếu. */
  flaw: string;
}

/** Hồ sơ truyện, chỉ phần nhân vật. */
export interface CastBible {
  /** Các nhân vật của truyện. */
  characters: readonly CastCharacter[];
}

/** Một đặc điểm nhân vật kèm nguồn. */
export interface CastTrait {
  /** Loại đặc điểm. */
  trait: ChapterCastTrait;
  /** Nội dung đặc điểm. */
  value: string;
  /** Do AI sinh trong hồ sơ truyện (hiện dấu AI). */
  fromAi: boolean;
}

/** Một nhân vật hiển thị ở tab Nhân vật. */
export interface CastMember {
  /** Tên hiển thị. */
  name: string;
  /** Vai, null khi chỉ có tên tách từ dàn ý. */
  role: string | null;
  /** Các đặc điểm, rỗng khi chỉ có tên. */
  traits: CastTrait[];
}

/** Danh sách nhân vật của chương kèm nguồn. */
export interface ChapterCast {
  /** Nơi lấy danh sách. */
  source: ChapterCastSource;
  /** Nhân vật theo thứ tự. */
  members: CastMember[];
}

/** Đầu vào dựng danh sách nhân vật. */
export interface ChapterCastInput {
  /** Tiêu đề chương. */
  title: string;
  /** Dàn ý chương. */
  outline: string;
  /** Hồ sơ truyện hiện hành, null khi chưa có hoặc đã cũ. */
  bible: CastBible | null;
}

/**
 * Dựng nhân vật từ hồ sơ truyện, mỗi đặc điểm đánh dấu do AI sinh.
 * @param character - Nhân vật trong hồ sơ.
 * @returns Nhân vật hiển thị kèm vai và bốn đặc điểm.
 */
function memberFromBible(character: CastCharacter): CastMember {
  const traits: CastTrait[] = [
    { trait: ChapterCastTrait.Want, value: character.want, fromAi: true },
    { trait: ChapterCastTrait.Need, value: character.need, fromAi: true },
    { trait: ChapterCastTrait.Fear, value: character.fear, fromAi: true },
    { trait: ChapterCastTrait.Flaw, value: character.flaw, fromAi: true },
  ];

  return { name: character.name, role: character.role, traits };
}

/**
 * Tên riêng đứng sau danh xưng, tìm từng dòng dàn ý (không nối xuyên dòng); chỉ khi dàn ý không có tên nào mới xét tiêu đề.
 * Tiêu đề viết hoa từng chữ ("Mẹ Ra Bến Xe") dễ cho tên giả nên là nguồn cuối.
 * @param title - Tiêu đề chương.
 * @param outline - Dàn ý chương.
 * @returns Tên riêng không trùng, theo thứ tự xuất hiện.
 */
function namesFromOutlineOrTitle(title: string, outline: string): string[] {
  const lines = outline.split(/\r?\n/u);
  const fromLines = lines.flatMap((line) => lifeStoryNames({ title: line, storyBible: null }));
  const unique = [...new Set(fromLines)];
  if (unique.length > 0) {
    return unique;
  }

  return lifeStoryNames({ title, storyBible: null });
}

/**
 * Danh sách nhân vật của chương: hồ sơ truyện, rồi tên tách từ dàn ý (tiêu đề khi dàn ý không có), rồi rỗng.
 * @param castInput - Tiêu đề, dàn ý và hồ sơ truyện hiện hành.
 * @returns Nguồn và các nhân vật.
 */
export function chapterCast(castInput: ChapterCastInput): ChapterCast {
  const characters = castInput.bible?.characters ?? [];
  if (characters.length > 0) {
    const members = characters.map(memberFromBible);

    return { source: ChapterCastSource.Bible, members };
  }

  const names = namesFromOutlineOrTitle(castInput.title, castInput.outline);
  if (names.length === 0) {
    return { source: ChapterCastSource.None, members: [] };
  }

  const members = names.map((name): CastMember => ({ name, role: null, traits: [] }));

  return { source: ChapterCastSource.Outline, members };
}
