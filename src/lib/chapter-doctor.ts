import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs } from "@/db/schema";
import type { NarratorKind } from "@/lib/flow/tts-used";
import { CRITIC_PASS_SCORE } from "@/lib/story/editor";
import { LIFE_DOCTOR_BLOCK_SCORE, LIFE_DOCTOR_PASS_SCORE } from "@/lib/story/life-doctor";
import type { StatusView } from "@/lib/settings-status";
import type { ChapterReview } from "@/lib/studio/script-review";
import { loadChapterReviews } from "@/lib/studio/script-review-query";

/** Nhãn đọc nhanh cho điểm Script Doctor theo hai ngưỡng đạt / chặn của kênh. */
export function doctorVerdict(score: number): StatusView {
  if (score >= LIFE_DOCTOR_PASS_SCORE) return { tone: "ok", label: "Đạt" };
  if (score >= LIFE_DOCTOR_BLOCK_SCORE) return { tone: "warn", label: "Cần xem" };
  return { tone: "bad", label: "Chưa đạt" };
}

/** Ngưỡng đạt điểm kịch bản theo thể loại: chuyện đời chấm bằng Script Doctor, lịch sử bằng Critic; thể loại khác không có ngưỡng. */
export function scriptPassScore(kind: NarratorKind): number | null {
  if (kind === "life") return LIFE_DOCTOR_PASS_SCORE;
  return kind === "history" ? CRITIC_PASS_SCORE : null;
}

/** Nhãn điểm kịch bản theo thể loại, dùng chung trang truyện và trang video: chuyện đời ba mức Doctor, lịch sử hai mức; null = thể loại không có ngưỡng. */
export function scriptScoreVerdict(score: number, kind: NarratorKind): StatusView | null {
  if (kind === "life") return doctorVerdict(score);
  const passScore = scriptPassScore(kind);
  if (passScore === null) return null;
  return score >= passScore ? { tone: "ok", label: "Đạt" } : { tone: "bad", label: "Chưa đạt" };
}

const SHORT_AXIS_LABEL: Record<string, string> = {
  "Xung đột và leo thang": "Leo thang",
  "Logic và nhân quả": "Nhân quả",
  "Tính chủ động của nhân vật": "Chủ động",
  "Tính nguyên bản": "Nguyên bản",
  "Khả năng giữ chân": "Giữ chân",
  "Cao trào và giải toả": "Cao trào",
};

/** Tên trục ngắn cho ô 2 cột trên điện thoại; tên không có trong bảng giữ nguyên. */
export function shortAxisLabel(label: string): string {
  return SHORT_AXIS_LABEL[label] ?? label;
}

/** Điểm của lượt `critic` mới nhất có điểm của chương (bảng `crew_jobs`) — chỉ SELECT; null = chưa chấm. */
export async function latestCriticScore(chapterId: number): Promise<number | null> {
  const [row] = await db()
    .select({ score: crewJobs.score })
    .from(crewJobs)
    .where(sql`${crewJobs.chapterId} = ${chapterId} and ${crewJobs.role} = 'critic' and ${crewJobs.score} is not null`)
    .orderBy(desc(crewJobs.id))
    .limit(1);
  return row?.score ?? null;
}

export type ChapterDoctor = { score: number; axes: ChapterReview["axes"] };

/**
 * Điểm Script Doctor của chương: ưu tiên lượt chấm đủ bảng trục (chuyện đời, `crew_jobs.output.breakdown`),
 * còn lại lấy điểm của lượt `critic` mới nhất không kèm trục. null = chưa chấm.
 */
export async function loadChapterDoctor(chapterId: number): Promise<ChapterDoctor | null> {
  const [reviews, score] = await Promise.all([loadChapterReviews(chapterId), latestCriticScore(chapterId)]);
  const latest = reviews[0];
  if (latest) return { score: latest.score, axes: latest.axes };
  return score === null ? null : { score, axes: [] };
}
