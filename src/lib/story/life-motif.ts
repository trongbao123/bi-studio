// Phát hiện trùng mô-típ giữa các truyện chuyện đời. Chẩn đoán 12/12/2026 (n=28 chương chờ, đọc DB): "hộp" 28/28, "giấu" 25/28,
// "vay/nợ" 27/28, "giỗ/đám tang" 23/28, "phong bì" 20/28, hàng xóm "bác/bà Tư" 13/28 — LIFE_FORBIDDEN_TROPES chỉ áp ở Story Architect
// nên không chặn được dàn ý. Mô-típ ở đây là NHÓM từ đồng nghĩa; toàn hàm thuần, service đọc DB rồi truyền văn bản vào.

import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList } from "@/lib/prompts/store";

/** Số truyện gần nhất được xét. */
export const LIFE_MOTIF_WINDOW = 5;
/** Một mô-típ có ở nhiều hơn ngần này truyện trong cửa sổ là "quá tay": dàn ý/hướng mới dính nó bị loại. */
export const LIFE_MOTIF_MAX_RECENT = 2;

/** Nhóm mô-típ: `cues` là cụm từ đồng nghĩa (so khớp nguyên từ, không phân biệt hoa thường/dấu câu). */
/** Mã các nhóm mô-típ theo thứ tự nhãn/từ khoá trong kho prompt. */
const MOTIF_IDS = [
  "hop",
  "giau",
  "vay-no",
  "phong-bi",
  "tang-gio",
  "bac-tu",
  "thu",
  "so-tiet-kiem",
  "di-chuc",
  "nhat-ky",
  "benh-nan-y",
  "hy-sinh",
] as const;

/** Dấu ngăn các từ khoá trong một mục của danh sách từ khoá mô-típ. */
const MOTIF_CUE_SEPARATOR = "|";

/** Nhóm mô-típ: `cues` là cụm từ đồng nghĩa (so khớp nguyên từ, không phân biệt hoa thường/dấu câu); nhãn và từ khoá lấy từ kho prompt. */
export function lifeMotifs(): { id: string; label: string; cues: string[] }[] {
  const labels = promptList(LifePromptKey.MotifLabels);
  const cueRows = promptList(LifePromptKey.MotifCues);

  return MOTIF_IDS.map((id, index) => ({ id, label: labels[index], cues: cueRows[index].split(MOTIF_CUE_SEPARATOR) }));
}

const normalize = (text: string) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

const byLongestFirst = (a: string, b: string) => b.length - a.length;

/** Một nhóm mô-típ: mã, nhãn và các từ khoá đồng nghĩa. */
type MotifDefinition = {
  /** Mã nhóm mô-típ. */
  id: string;
  /** Nhãn dễ đọc của nhóm. */
  label: string;
  /** Từ khoá đồng nghĩa nhận ra nhóm. */
  cues: readonly string[];
};

/** Regex một nhóm: cụm dài thử trước để "chiếc hộp thiếc" chỉ đếm một lần, không tính thêm "hộp thiếc". */
function motifPatterns(): { id: string; pattern: RegExp }[] {
  const patternOf = (motif: MotifDefinition): { id: string; pattern: RegExp } => {
    const cues = [...motif.cues].map(normalize).sort(byLongestFirst).join("|");

    return { id: motif.id, pattern: new RegExp(`(?<= )(?:${cues})(?= )`, "gu") };
  };

  return lifeMotifs().map(patternOf);
}

function mentionCount(paddedText: string, pattern: RegExp): number {
  return paddedText.match(pattern)?.length ?? 0;
}

/** Id các mô-típ được nhắc ít nhất `minMentions` lần trong văn bản (dàn ý: 1 lần; truyện dài: 3 lần để không tính nhắc thoáng qua). */
export function lifeMotifsIn(text: string, minMentions = 1): string[] {
  const padded = ` ${normalize(text)} `;
  const mentioned = motifPatterns().filter(({ pattern }) => mentionCount(padded, pattern) >= minMentions);

  return mentioned.map(({ id }) => id);
}

/** Nhãn dễ đọc của các id mô-típ (cho prompt/log). */
export function lifeMotifLabels(ids: readonly string[]): string[] {
  return ids.map((id) => lifeMotifs().find((motif) => motif.id === id)?.label ?? id);
}

/** Từ tập mô-típ của từng truyện (cũ → mới): id mô-típ có ở hơn LIFE_MOTIF_MAX_RECENT trong LIFE_MOTIF_WINDOW truyện cuối. */
export function overusedMotifIds(motifsPerStory: readonly (readonly string[])[]): string[] {
  const recent = motifsPerStory.slice(-LIFE_MOTIF_WINDOW);
  const ids = lifeMotifs().map((motif) => motif.id);
  const overused = ids.filter((id) => recent.filter((motifs) => motifs.includes(id)).length > LIFE_MOTIF_MAX_RECENT);

  return overused;
}

/** Mô-típ quá tay trong các văn bản truyện gần đây (cũ → mới). */
export function lifeOverusedMotifs(recentTexts: readonly string[], minMentions = 1): string[] {
  return overusedMotifIds(recentTexts.slice(-LIFE_MOTIF_WINDOW).map((text) => lifeMotifsIn(text, minMentions)));
}

type TitledDraft = { title: string; outline: string };

/** Một dàn ý bị loại và các mô-típ quá tay nó dính. */
export type RejectedOutline<T extends TitledDraft> = { draft: T; motifs: string[] };

/** Dàn ý của lứa mới dính mô-típ đã có ở hơn 2/5 truyện gần nhất, kèm các mô-típ dính. */
export function lifeOutlineMotifHits<T extends TitledDraft>(drafts: readonly T[], previousOutlines: readonly string[]): RejectedOutline<T>[] {
  const overused = new Set(lifeOverusedMotifs(previousOutlines));
  return drafts
    .map((draft) => ({ draft, motifs: lifeMotifsIn(`${draft.title}\n${draft.outline}`).filter((id) => overused.has(id)) }))
    .filter((hit) => hit.motifs.length);
}

/**
 * Tách lứa dàn ý theo mô-típ: loại dàn ý dính mô-típ lặp quá tay. Loại hết thì giữ đúng một dàn ý ít dính
 * nhất (hàng đợi truyện không được cạn vì bộ lọc).
 */
export function lifeOutlineMotifSplit<T extends TitledDraft>(drafts: readonly T[], previousOutlines: readonly string[]): { kept: T[]; rejected: RejectedOutline<T>[] } {
  const rejected = lifeOutlineMotifHits(drafts, previousOutlines);
  const kept = drafts.filter((draft) => !rejected.some((hit) => hit.draft === draft));
  if (kept.length || !rejected.length) return { kept, rejected };
  const least = rejected.reduce((best, s) => (s.motifs.length < best.motifs.length ? s : best));
  return { kept: [least.draft], rejected: rejected.filter((s) => s !== least) };
}
