// Analyst (spec §9): các hàm THUẦN cho vòng cải tiến Sổ kinh nghiệm — tìm điểm rơi trên đường giữ chân,
// ánh xạ điểm rơi về shot/EDL, co giãn kích cỡ mẫu trial theo sản lượng kênh, và đánh giá một quy tắc trial
// đã chạy đủ (hay chưa đủ) mẫu. File không I/O (không DB/AI/fetch) — `pipeline/crew/analyst-job.ts` gọi các
// hàm này để quyết định, phần đọc/ghi DB và gọi AI sống ở đó.
import type { DirectorShot, Edl, EdlShot } from "./edl";
import { splitParagraphs } from "@/lib/story/paragraphs";
import type { RetentionPoint } from "@/lib/youtube-analytics";

/** Một điểm rơi trên đường giữ chân: `at` là giây tuyệt đối của video, `drop` là tỉ lệ người xem mất trong cửa sổ đó. */
export type RetentionDrop = { at: number; drop: number };

/** Cửa sổ tìm điểm rơi = 5% thời lượng video (đủ để thấy một đoạn tụt dốc, không quá vụn theo từng điểm dữ liệu). */
const DROP_WINDOW_RATIO = 0.05;
/** Bỏ 3% đầu video — khán giả rơi rụng ở đây là tự nhiên (lướt thử), không phải lỗi dựng. */
const EARLY_DROP_IGNORE_RATIO = 0.03;

/** Chỉ so sánh hai mốc đo cách nhau 5% thời lượng. EPSILON bù sai số cộng các tỉ lệ thập phân. */
function measuredWindowEnd(curve: RetentionPoint[], fromIndex: number): RetentionPoint | undefined {
  const targetRatio = curve[fromIndex].ratio + DROP_WINDOW_RATIO;
  for (let i = fromIndex + 1; i < curve.length; i++) {
    const point = curve[i];
    if (point.ratio < targetRatio - Number.EPSILON) continue;
    if (Math.abs(point.ratio - targetRatio) <= Number.EPSILON) return point;
    break;
  }
  return undefined;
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
    const end = measuredWindowEnd(sorted, i);
    if (!end) continue;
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

/** 1 video đạt điểm rơi ≥ ngưỡng này (15 điểm % giữ chân trong 5% thời lượng) coi là bằng chứng đủ để đề xuất quy tắc một mình (spec §9: "1 video có điểm rơi > ngưỡng"). */
export const SINGLE_VIDEO_DROP_EVIDENCE = 0.15;

/** Nguồn đoạn lời đọc tại điểm rơi, từ chính xác nhất tới kém chính xác nhất. */
export type NarrationSource = "edl" | "director" | "estimated";

/** Đoạn lời đọc quanh điểm rơi kèm nguồn — `estimated` chỉ là ước lượng theo tỉ lệ, phải ghi rõ khi đưa vào prompt/output. */
export type NarrationExcerpt = { source: NarrationSource; text: string };

/** Shot đạo diễn + lời kể từng shot (cùng hình dạng `ExpandedDirectorShots` của pipeline, khai ở đây để `src/lib` không import ngược `pipeline/`). */
export type NarrationDirectorData = { shots: DirectorShot[]; narrationByShotId: Record<string, string>; coldOpenSeconds?: number };

export type NarrationAroundInput = {
  /** Giây tuyệt đối của điểm rơi trên video đã xuất bản. */
  at: number;
  durationSec: number;
  /** Shot EDL đã định vị tại `at` (`shotAt`), `null` = không có EDL hoặc không định vị được. */
  edlShot: EdlShot | null;
  director: NarrationDirectorData | null;
  /** Nội dung chương gốc (`chapters.content`) — nguồn ước lượng cuối cùng. */
  chapterContent: string;
};

/** Đoạn trích lời đọc tối đa gửi AI — giữ prompt gọn dù chương dài. */
const NARRATION_EXCERPT_MAX_CHARS = 1_500;
/** Nội dung ngắn hơn ngưỡng này không đủ để ước lượng theo tỉ lệ (quá ít đoạn để chia). */
const MIN_ESTIMATABLE_CONTENT_CHARS = 100;
const PARAGRAPH_JOINER = "\n\n";

function edlNarration(o: NarrationAroundInput): NarrationExcerpt | null {
  const text = o.edlShot ? o.director?.narrationByShotId[o.edlShot.shotId] : undefined;
  return text ? { source: "edl", text } : null;
}

function directorNarration(o: NarrationAroundInput): NarrationExcerpt | null {
  if (!o.director) return null;
  const shot = directorShotAt(o.director.shots, o.at - (o.director.coldOpenSeconds ?? 0));
  const text = shot ? o.director.narrationByShotId[shot.id] : undefined;
  return text ? { source: "director", text } : null;
}

/** Chỉ số đoạn chứa ký tự ở vị trí `position` (tính trên tổng độ dài các đoạn); `position` ≥ tổng → đoạn cuối. */
function paragraphIndexAt(paragraphs: string[], position: number): number {
  let end = 0;
  for (let index = 0; index < paragraphs.length; index++) {
    end += paragraphs[index].length;
    if (position < end) return index;
  }
  return paragraphs.length - 1;
}

function estimatedNarration(o: NarrationAroundInput): NarrationExcerpt | null {
  if (o.durationSec <= 0 || o.chapterContent.trim().length < MIN_ESTIMATABLE_CONTENT_CHARS) return null;
  const paragraphs = splitParagraphs(o.chapterContent).map((paragraph) => paragraph.trim()).filter((paragraph) => paragraph.length > 0);
  const totalChars = paragraphs.reduce((sum, paragraph) => sum + paragraph.length, 0);
  const ratio = Math.min(1, Math.max(0, o.at / o.durationSec));
  const center = paragraphIndexAt(paragraphs, ratio * totalChars);
  const windowText = paragraphs.slice(Math.max(0, center - 1), center + 2).join(PARAGRAPH_JOINER);
  const text = windowText.length > NARRATION_EXCERPT_MAX_CHARS ? paragraphs[center].slice(0, NARRATION_EXCERPT_MAX_CHARS) : windowText;
  return { source: "estimated", text };
}

/**
 * Lời đọc quanh điểm rơi `at`, lấy từ nguồn tốt nhất có: lời kể của shot EDL → lời kể của shot đạo diễn phủ mốc giây
 * (video đăng trước khi có EDL) → đoạn truyện chọn theo tỉ lệ `at/durationSec` trên `chapterContent` (kèm 1 đoạn trước/sau,
 * sai số ±1 đoạn, giả định lời đọc theo đúng thứ tự nội dung nên tỉ lệ ký tự ≈ tỉ lệ thời gian). `null` = không nguồn nào dùng được.
 */
export function narrationAround(o: NarrationAroundInput): NarrationExcerpt | null {
  return edlNarration(o) ?? directorNarration(o) ?? estimatedNarration(o);
}

/**
 * Lượt phân tích `done` đã chốt chưa. Lượt ghi trước khi có nguồn lời đọc dự phòng (điểm rơi ≥ ngưỡng mà output chưa có
 * khoá `narrationSource`) chưa chốt — video được phân tích lại; lượt mới luôn ghi `narrationSource` nên chỉ bị xét lại một lần.
 */
export function isAnalysisSettled(output: unknown): boolean {
  if (typeof output !== "object" || output === null) return true;
  const record = output as { drops?: unknown };
  if (!Array.isArray(record.drops)) return true;
  const hadStrongDrop = record.drops.some((drop) => typeof drop?.drop === "number" && drop.drop >= SINGLE_VIDEO_DROP_EVIDENCE);
  return !hadStrongDrop || "narrationSource" in output;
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
