// Giây bắt đầu/kết thúc + loại cảnh + vài chữ lời kể của mỗi shot Director, nén dạng CỘT (columnar) để ghi
// vào `crew_jobs.output` của lượt `director`. Review round 2: EDL của Film Editor KHÔNG còn mang theo
// `directorShots` nữa — video dài (lịch sử 1000+ shot) cộng thêm mảng object `{id,start,end,kind,narration}`
// làm `output` vượt `capOutput` (200 KB), cắt mất LUÔN CẢ EDL. Tách riêng sang lượt `director` (vai đã mở từ
// Task 3 — `pipeline/history-render.ts`/`pipeline/render.ts`) và nén dạng cột (mỗi field một mảng, `shotId`
// ngầm định = `shotIdOf(index)`, giây tròn 2 chữ số thập phân, loại cảnh mã 1 chữ) giữ kích thước nhỏ ngay cả
// với video rất nhiều shot. File THUẦN (không I/O/DB/AI) — `pipeline/crew/analyst-job.ts` gọi khi đọc lại.
import { z } from "zod";
import { shotIdOf, type DirectorShot } from "@/lib/crew/edl";
import type { Shot } from "@/lib/story/storyboard";

/** Bất kỳ gì có giây bắt đầu/kết thúc (+ loại cảnh tuỳ chọn, lịch sử) — không cần đủ hình dạng `DirectorShot`/`Shot`. */
export type CompactableShot = { start: number; end: number; kind?: string };

/** Giống `Cue` (`pipeline/text.ts`) nhưng chỉ cần 3 field này — tránh file này phải import kiểu ngược từ `pipeline/`. */
export type NarratedSpan = { start: number; end: number; text: string };

/**
 * Hình dạng NÉN lưu vào `crew_jobs.output` của lượt `director` — cột (mỗi field một mảng cùng độ dài, chỉ số
 * mảng = thứ tự shot) thay vì mảng object, giảm đáng kể kích thước JSON (không lặp lại tên field mỗi shot).
 * `shotId` không lưu — ngầm định `shotIdOf(index)`, đúng cách Film Editor gán id (xem `edl.ts`).
 */
export type CompactDirectorShots = {
  v: 1;
  start: number[];
  end: number[];
  /** Mã 1 chữ của loại cảnh (`SHORT_KIND_CODE`); rỗng nếu shot không có `kind` (vd chuyện đời). */
  kind: string[];
  /** Vài chữ đầu lời kể che phủ shot — rỗng nếu không có cue nào chạm khoảng đó. */
  text: string[];
  /** Giây mở đầu trailer, nếu Director đã biết lúc ghi (hiện luôn bỏ trống — Film Editor mới quyết định mở đầu, sau lượt Director). */
  coldOpenSeconds?: number;
};

/** Giữ 2 chữ số thập phân (10ms) — đủ chính xác cho mốc giây video, giảm độ dài chuỗi số so với full precision. */
const DECIMAL_SCALE = 100;
const round2 = (seconds: number): number => Math.round(seconds * DECIMAL_SCALE) / DECIMAL_SCALE;

/** `SceneKind` (lịch sử: map/terrain/card/art) → mã 1 chữ, giảm kích thước cột `kind`. */
const SHORT_KIND_CODE: Record<string, string> = { map: "m", terrain: "t", card: "c", art: "a" };
const LONG_KIND_CODE: Record<string, string> = Object.fromEntries(Object.entries(SHORT_KIND_CODE).map(([longCode, shortCode]) => [shortCode, longCode]));

/** Lời kể hiện ra ở Studio/prompt AI chỉ cần vài chữ đầu — cắt ngắn giữ `output` gọn dù video rất nhiều shot. */
const NARRATION_PREVIEW_CHARS = 60;

/** Vài chữ đầu lời kể che phủ khoảng `[start, end)` — ghép các cue chạm khoảng đó rồi cắt ngắn. */
function narrationPreview(cues: NarratedSpan[], start: number, end: number): string {
  const text = cues
    .filter((cue) => cue.end > start && cue.start < end)
    .map((cue) => cue.text)
    .join(" ")
    .trim();
  return text.length > NARRATION_PREVIEW_CHARS ? text.slice(0, NARRATION_PREVIEW_CHARS) : text;
}

/** Nén `shots` + lời kể (`cues`) thành dạng cột — gọi khi ghi `crew_jobs.output` của lượt `director`. */
export function compactDirectorShots(shots: CompactableShot[], cues: NarratedSpan[], coldOpenSeconds?: number): CompactDirectorShots {
  return {
    v: 1,
    start: shots.map((shot) => round2(shot.start)),
    end: shots.map((shot) => round2(shot.end)),
    kind: shots.map((shot) => (shot.kind ? SHORT_KIND_CODE[shot.kind] ?? shot.kind : "")),
    text: shots.map((shot) => narrationPreview(cues, shot.start, shot.end)),
    ...(coldOpenSeconds !== undefined ? { coldOpenSeconds } : {}),
  };
}

/** `CompactDirectorShots` đã giãn — `DirectorShot[]` dùng cho `shotAt` + lời kể tra theo id shot. */
export type ExpandedDirectorShots = { shots: DirectorShot[]; narrationByShotId: Record<string, string>; coldOpenSeconds?: number };

/** Giãn ngược `CompactDirectorShots` — Analyst gọi khi đọc lại lượt `director` sau khi render xong. */
export function expandDirectorShots(compact: CompactDirectorShots): ExpandedDirectorShots {
  const shots: DirectorShot[] = compact.start.map((start, index) => ({
    id: shotIdOf(index),
    start,
    end: compact.end[index],
    kind: compact.kind[index] ? ((LONG_KIND_CODE[compact.kind[index]] ?? compact.kind[index]) as DirectorShot["kind"]) : undefined,
  }));
  const narrationByShotId: Record<string, string> = {};
  compact.text.forEach((text, index) => {
    if (text) narrationByShotId[shotIdOf(index)] = text;
  });
  return { shots, narrationByShotId, coldOpenSeconds: compact.coldOpenSeconds };
}

/** Hình dạng NÉN lưu trong `crew_jobs.output` của lượt `director` — xem `compactDirectorShots`/`CompactDirectorShots` ở `./director-shots.ts`. */
export const compactDirectorShotsSchema = z.object({
  v: z.literal(1),
  start: z.array(z.number()),
  end: z.array(z.number()),
  kind: z.array(z.string()),
  text: z.array(z.string()),
  coldOpenSeconds: z.number().optional(),
});

/** Tên tiếng Việt của mỗi loại cảnh đạo diễn chọn — dùng cho tóm tắt vai director (history-render.ts). */
const SHOT_KIND_LABEL: Record<Shot["kind"], string> = { map: "bản đồ", art: "tranh", card: "thẻ", terrain: "3D" };

/** "N cảnh: X bản đồ, Y tranh…" theo kế hoạch của đạo diễn (trước khi cảnh nào phải lùi cấp vì thiếu dữ liệu). */
export function shotKindBreakdown(shots: Shot[]): string {
  const counts = new Map<Shot["kind"], number>();
  for (const shot of shots) counts.set(shot.kind, (counts.get(shot.kind) ?? 0) + 1);
  return [...counts].map(([kind, n]) => `${n} ${SHOT_KIND_LABEL[kind]}`).join(", ");
}
