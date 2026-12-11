// Quy đổi mốc giữa hệ quy chiếu narration (shot, cue) và file đã dựng có cold open đứng trước (chỉ kênh lịch sử).
import type { QcIssue } from "@/lib/crew/qc-types";
import type { Cue } from "../text";

/** Đoạn mở đầu trailer (cold open, chỉ kênh lịch sử) đứng TRƯỚC narration trong `file` — trailer dựng lại từ
 * nhiều shot rút ngắn, KHÔNG giữ tỉ lệ thời gian của `shots`, nên mốc QC rơi trong đoạn này không suy được
 * đúng shot theo giây (phải gắn thẳng vào `shotIds`); mốc SAU đoạn này trừ `seconds` mới về đúng giây của
 * `shots` (xem `toNarrationIssue`). Không có cold open (chuyện đời) thì bỏ trống. */
export type ColdOpenInfo = { seconds: number; shotIds: string[] };

/**
 * Lỗi QC ở giây CỦA `file` → lỗi ở hệ quy chiếu `shots` (giây narration) để `issuesToShots`/`patchEdl` dùng
 * đúng. Lỗi rơi trong cold open (`at < coldOpen.seconds`) không suy được shot theo giây (trailer rút ngắn,
 * không giữ tỉ lệ) → gắn thẳng `shotIds` vào các shot cold open dùng, giữ `at`/`until` nguyên (không dùng để
 * suy shot nữa khi đã có `shotIds`). Lỗi sau cold open → trừ `coldOpen.seconds`, về đúng giây narration.
 */
export function toNarrationIssue(issue: QcIssue, coldOpen: ColdOpenInfo | undefined): QcIssue {
  if (!coldOpen || coldOpen.seconds <= 0) return issue;
  if (issue.at < coldOpen.seconds) return { ...issue, at: 0, until: Math.max(0, issue.until - coldOpen.seconds), shotIds: issue.shotIds?.length ? issue.shotIds : coldOpen.shotIds };
  return { ...issue, at: issue.at - coldOpen.seconds, until: issue.until - coldOpen.seconds };
}

/** Mốc `cues` (narration) quy về giây CỦA `file` (cộng cold open đứng trước) — để QC máy so đúng với mốc thật trên file đang đo. */
export function cuesInFileTime(cues: Cue[], coldOpen: ColdOpenInfo | undefined): Cue[] {
  const offset = coldOpen?.seconds ?? 0;
  return offset > 0 ? cues.map((cue) => ({ ...cue, start: cue.start + offset, end: cue.end + offset })) : cues;
}
