// Phát hiện trùng mô-típ giữa các truyện chuyện đời. Chẩn đoán 12/12/2026 (n=28 chương chờ, đọc DB): "hộp" 28/28, "giấu" 25/28,
// "vay/nợ" 27/28, "giỗ/đám tang" 23/28, "phong bì" 20/28, hàng xóm "bác/bà Tư" 13/28 — LIFE_FORBIDDEN_TROPES chỉ áp ở Story Architect
// nên không chặn được dàn ý. Mô-típ ở đây là NHÓM từ đồng nghĩa; toàn hàm thuần, service đọc DB rồi truyền văn bản vào.

/** Số truyện gần nhất được xét. */
export const LIFE_MOTIF_WINDOW = 5;
/** Một mô-típ có ở nhiều hơn ngần này truyện trong cửa sổ là "quá tay": dàn ý/hướng mới dính nó bị loại. */
export const LIFE_MOTIF_MAX_RECENT = 2;

/** Nhóm mô-típ: `cues` là cụm từ đồng nghĩa (so khớp nguyên từ, không phân biệt hoa thường/dấu câu). */
export const LIFE_MOTIFS = [
  { id: "hop", label: "chiếc hộp chứa bí mật", cues: ["chiếc hộp", "cái hộp", "hộp thiếc", "hộp bánh quy", "hộp sắt", "hộp gỗ", "hộp giày", "hộp tôn", "hộp kỷ niệm", "hộp cũ"] },
  { id: "giau", label: "giấu giếm", cues: ["giấu", "giấu giếm", "che giấu", "giấu kín"] },
  { id: "vay-no", label: "vay mượn / nợ nần", cues: ["vay", "nợ", "vay nợ", "mượn tiền", "nợ nần", "khoản nợ", "vay nặng lãi", "tín dụng đen", "trả nợ"] },
  { id: "phong-bi", label: "phong bì tiền", cues: ["phong bì", "phong bao", "bì thư", "gói tiền"] },
  { id: "tang-gio", label: "đám tang / đám giỗ", cues: ["đám tang", "đám giỗ", "ngày giỗ", "giỗ đầu", "giỗ", "tang lễ", "lễ tang", "đưa tang"] },
  { id: "bac-tu", label: "hàng xóm bác/bà Tư", cues: ["bác tư", "bà tư", "chú tư", "ông tư", "cô tư", "dì tư"] },
  { id: "thu", label: "lá thư để lại", cues: ["lá thư", "bức thư", "thư để lại", "thư tay", "lá thư cuối"] },
  { id: "so-tiet-kiem", label: "sổ tiết kiệm / cuốn sổ", cues: ["sổ tiết kiệm", "cuốn sổ", "sổ tay"] },
  { id: "di-chuc", label: "di chúc", cues: ["di chúc"] },
  { id: "nhat-ky", label: "nhật ký", cues: ["nhật ký"] },
  { id: "benh-nan-y", label: "bệnh hiểm nghèo / viện phí", cues: ["ung thư", "bệnh nan y", "bệnh hiểm nghèo", "giai đoạn cuối", "viện phí", "chạy thận", "đột quỵ"] },
  { id: "hy-sinh", label: "hy sinh âm thầm", cues: ["hy sinh", "hi sinh", "âm thầm"] },
] as const;

const normalize = (text: string) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

const byLongestFirst = (a: string, b: string) => b.length - a.length;

/** Regex một nhóm: cụm dài thử trước để "chiếc hộp thiếc" chỉ đếm một lần, không tính thêm "hộp thiếc". */
const MOTIF_PATTERNS = LIFE_MOTIFS.map((motif) => ({
  id: motif.id,
  pattern: new RegExp(`(?<= )(?:${[...motif.cues].map(normalize).sort(byLongestFirst).join("|")})(?= )`, "gu"),
}));

function mentionCount(paddedText: string, pattern: RegExp): number {
  return paddedText.match(pattern)?.length ?? 0;
}

/** Id các mô-típ được nhắc ít nhất `minMentions` lần trong văn bản (dàn ý: 1 lần; truyện dài: 3 lần để không tính nhắc thoáng qua). */
export function lifeMotifsIn(text: string, minMentions = 1): string[] {
  const padded = ` ${normalize(text)} `;
  return MOTIF_PATTERNS.filter(({ pattern }) => mentionCount(padded, pattern) >= minMentions).map(({ id }) => id);
}

/** Nhãn dễ đọc của các id mô-típ (cho prompt/log). */
export function lifeMotifLabels(ids: readonly string[]): string[] {
  return ids.map((id) => LIFE_MOTIFS.find((motif) => motif.id === id)?.label ?? id);
}

/** Từ tập mô-típ của từng truyện (cũ → mới): id mô-típ có ở hơn LIFE_MOTIF_MAX_RECENT trong LIFE_MOTIF_WINDOW truyện cuối. */
export function overusedMotifIds(motifsPerStory: readonly (readonly string[])[]): string[] {
  const recent = motifsPerStory.slice(-LIFE_MOTIF_WINDOW);
  return LIFE_MOTIFS.map((motif) => motif.id).filter((id) => recent.filter((motifs) => motifs.includes(id)).length > LIFE_MOTIF_MAX_RECENT);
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
