// Analyst (spec §9): các hàm THUẦN cho vòng cải tiến Sổ kinh nghiệm — tìm điểm rơi trên đường giữ chân,
// ánh xạ điểm rơi về shot/EDL, co giãn kích cỡ mẫu trial theo sản lượng kênh, và đánh giá một quy tắc trial
// đã chạy đủ (hay chưa đủ) mẫu. File không I/O (không DB/AI/fetch) — `pipeline/crew/analyst-job.ts` gọi các
// hàm này để quyết định, phần đọc/ghi DB và gọi AI sống ở đó.
import type { DirectorShot, Edl, EdlShot } from "./edl";
import type { RetentionPoint } from "@/lib/youtube-analytics";
import type { Cue } from "@/../pipeline/text";

/** Một điểm rơi trên đường giữ chân: `at` là giây tuyệt đối của video, `drop` là tỉ lệ người xem mất trong cửa sổ đó. */
export type RetentionDrop = { at: number; drop: number };

/** Cửa sổ tìm điểm rơi = 5% thời lượng video (đủ để thấy một đoạn tụt dốc, không quá vụn theo từng điểm dữ liệu). */
const DROP_WINDOW_RATIO = 0.05;
/** Bỏ 3% đầu video — khán giả rơi rụng ở đây là tự nhiên (lướt thử), không phải lỗi dựng. */
const EARLY_DROP_IGNORE_RATIO = 0.03;

/** Điểm trên `curve` mà `ratio` đã vượt `fromRatio + DROP_WINDOW_RATIO` — không có thì lấy điểm cuối đường cong. */
function windowEnd(curve: RetentionPoint[], fromIndex: number): RetentionPoint {
  const start = curve[fromIndex];
  const targetRatio = start.ratio + DROP_WINDOW_RATIO;
  for (let i = fromIndex + 1; i < curve.length; i++) {
    if (curve[i].ratio >= targetRatio) return curve[i];
  }
  return curve[curve.length - 1];
}

/**
 * Các điểm rơi lớn nhất trên đường giữ chân: với mỗi điểm (sau 3% đầu), so tỉ lệ giữ chân với điểm cách đó
 * 5% thời lượng — độ dốc giảm (`drop`) lớn nhất xếp trước. Trả tối đa `topN` điểm, giây tuyệt đối (`at`)
 * suy từ `ratio * seconds`.
 */
export function findDrops(curve: RetentionPoint[], seconds: number, topN = 3): RetentionDrop[] {
  const sorted = [...curve].sort((a, b) => a.ratio - b.ratio);
  const drops: RetentionDrop[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    if (start.ratio < EARLY_DROP_IGNORE_RATIO) continue;
    const end = windowEnd(sorted, i);
    const drop = start.watch - end.watch;
    if (drop > 0) drops.push({ at: start.ratio * seconds, drop });
  }
  return drops.sort((a, b) => b.drop - a.drop).slice(0, topN);
}

/** Shot của đạo diễn phủ mốc giây `at` (biên nửa-mở `[start, end)`, giống `shotsOverlapping` ở Film Editor). */
function directorShotAt(shots: DirectorShot[], at: number): DirectorShot | undefined {
  return shots.find((shot) => at >= shot.start && at < shot.end);
}

/**
 * Shot EDL tại mốc giây TUYỆT ĐỐI `at` của video đã xuất bản. Video lịch sử có mở đầu trailer
 * (`edl.coldOpen.seconds`) ghép TRƯỚC shot đầu tiên — giây tuyệt đối của video xuất bản vì vậy LỆCH so với
 * mốc giây `shots[].start/end` (đo trên kịch bản gốc, không tính mở đầu): `at` rơi trong mở đầu
 * (`at < coldOpen.seconds`) thì lấy shot ĐẦU của `coldOpen.shotIds`; ngược lại trừ `coldOpen.seconds` rồi tra
 * như bình thường. Chuyện đời không có mở đầu trailer (`coldOpen.seconds = 0`, xem `EMPTY_COLD_OPEN`) nên
 * phép trừ không đổi gì — cùng một công thức dùng chung cho cả 2 kênh. Không định vị được thì `null` ("shot unknown").
 */
export function shotAt(edl: Edl, shots: DirectorShot[], at: number): EdlShot | null {
  const coldOpenSeconds = edl.coldOpen.seconds;
  if (at < coldOpenSeconds) {
    const firstColdOpenShotId = edl.coldOpen.shotIds[0];
    return edl.shots.find((edlShot) => edlShot.shotId === firstColdOpenShotId) ?? null;
  }
  const shot = directorShotAt(shots, at - coldOpenSeconds);
  if (!shot) return null;
  return edl.shots.find((edlShot) => edlShot.shotId === shot.id) ?? null;
}

/** Kênh ra dưới ngần này video/2 tuần thì trial size = 3, từ đó trở lên thì 5 (ràng buộc chung). */
const LOW_OUTPUT_VIDEOS_PER_2_WEEKS = 4;
const TRIAL_SIZE_LOW_OUTPUT = 3;
const TRIAL_SIZE_HIGH_OUTPUT = 5;

/** N video dùng để đánh giá một quy tắc trial — co giãn theo sản lượng kênh 2 tuần gần nhất (ràng buộc chung). */
export function trialSize(videosLast14Days: number): 3 | 5 {
  return videosLast14Days < LOW_OUTPUT_VIDEOS_PER_2_WEEKS ? TRIAL_SIZE_LOW_OUTPUT : TRIAL_SIZE_HIGH_OUTPUT;
}

/** Quy tắc trial quá 21 ngày chưa đủ N video thì vẫn đánh giá với số video đang có (ràng buộc chung) — không "ngủ" chờ mẫu. */
const TRIAL_MAX_DAYS = 21;
const MS_PER_DAY = 86_400_000;
/** Giữ chân 30s trung bình phải tăng ≥ 2 điểm % mới coi là tốt hơn rõ rệt. */
const LESSON_IMPROVEMENT_THRESHOLD_PCT = 2;

export type EvaluateLessonInput = { before: number[]; after: number[]; startedAt: Date; now: Date; n: number };
export type LessonEvaluation = { status: "trial" | "active" | "retired"; reason: string; fewSamples: boolean };

const average = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Đánh giá một quy tắc trial (spec §9): metric là giữ chân 30s trung bình. Chưa đủ `n` video VÀ chưa quá 21
 * ngày kể từ `startedAt` → giữ `trial`, chờ thêm mẫu. Ngược lại (đủ mẫu, hoặc quá 21 ngày dù thiếu mẫu) →
 * đánh giá ngay: trung bình sau ≥ trước + 2 điểm % thì `active`, không thì `retired`; thiếu mẫu lúc đánh giá
 * thì `fewSamples: true` để nơi gọi ghi rõ "ít mẫu" trong lý do.
 */
export function evaluateLesson(o: EvaluateLessonInput): LessonEvaluation {
  const { before, after, startedAt, now, n } = o;
  const daysSinceStart = (now.getTime() - startedAt.getTime()) / MS_PER_DAY;
  const enoughSamples = after.length >= n;
  const pastTrialWindow = daysSinceStart > TRIAL_MAX_DAYS;

  if (!enoughSamples && !pastTrialWindow) {
    return { status: "trial", reason: `Đang có ${after.length}/${n} video trial, còn trong 21 ngày đánh giá.`, fewSamples: false };
  }

  const fewSamples = !enoughSamples;
  const beforeAvg = average(before);
  const afterAvg = average(after);
  const delta = afterAvg - beforeAvg;
  const sampleNote = fewSamples ? ` (ít mẫu: ${after.length}/${n} video)` : "";

  if (delta >= LESSON_IMPROVEMENT_THRESHOLD_PCT) {
    return { status: "active", reason: `Giữ chân 30s trung bình tăng ${delta.toFixed(1)} điểm %${sampleNote}.`, fewSamples };
  }
  return { status: "retired", reason: `Giữ chân 30s trung bình không tăng rõ (${delta.toFixed(1)} điểm %)${sampleNote}.`, fewSamples };
}

/**
 * `DirectorShot` + vài chữ đầu lời kể che phủ shot đó — hình dạng LƯU VÀO `crew_jobs.output` của lượt
 * `film-editor` (`pipeline/history-transitions.ts`, `pipeline/render.ts`) để Analyst đọc lại SAU KHI render
 * xong: `DirectorShot[]` (có giây bắt đầu/kết thúc) chỉ sống trong bộ nhớ lúc render, không được lưu ở đâu
 * khác (xem ghi chú đầu `pipeline/crew/analyst-job.ts`).
 */
export type StoredDirectorShot = { id: string; start: number; end: number; kind?: string; narration?: string };

/** Vài chữ đầu lời kể che phủ khoảng `[start, end)` — ghép các cue chạm khoảng đó, cắt ngắn cho prompt AI đọc. */
const NARRATION_PREVIEW_CHARS = 120;

function narrationPreview(cues: Cue[], start: number, end: number): string | undefined {
  const text = cues
    .filter((cue) => cue.end > start && cue.start < end)
    .map((cue) => cue.text)
    .join(" ")
    .trim();
  return text ? text.slice(0, NARRATION_PREVIEW_CHARS) : undefined;
}

/** Gắn vài chữ đầu lời kể vào mỗi shot — Film Editor gọi khi ghi `crew_jobs.output`, Analyst đọc lại qua `shotAt`. */
export function storedDirectorShots(shots: DirectorShot[], cues: Cue[]): StoredDirectorShot[] {
  return shots.map((shot) => ({ id: shot.id, start: shot.start, end: shot.end, kind: shot.kind, narration: narrationPreview(cues, shot.start, shot.end) }));
}
