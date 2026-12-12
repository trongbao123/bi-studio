import type { Video } from "@/db/schema";

export type ChapterStepTone = "ok" | "warn" | "bad" | "idle" | "run";
export type ChapterStep = { label: string; tone: ChapterStepTone; href: string | null; cta: string | null };
export type ChapterVideoState = { id: number; status: Video["status"]; uploadStatus: Video["uploadStatus"] };

const REVIEW_HREF = "/videos?loc=review";

function videoStep(video: ChapterVideoState): ChapterStep {
  const href = `/videos/${video.id}`;
  if (video.status === "failed" || video.uploadStatus === "failed") return { label: "Video lỗi", tone: "bad", href, cta: "Xem lỗi" };
  if (video.status === "published") return { label: "Đã đăng", tone: "ok", href, cta: "Xem" };
  if (video.status === "rendering") return { label: "Đang dựng", tone: "run", href, cta: "Xem" };
  if (video.status === "awaiting_approval" || video.status === "held") return { label: "Chờ duyệt video", tone: "warn", href: REVIEW_HREF, cta: "Duyệt" };
  if (video.status === "ready") return { label: "Chờ đăng", tone: "warn", href, cta: "Xem" };
  return { label: "Chờ dựng", tone: "idle", href, cta: "Xem" };
}

/** Bước hiện tại của một chương, từ dàn ý tới video — một nhãn màu + một nút đúng việc cần làm. */
export function chapterStep(chapter: { id: number; status: string }, video: ChapterVideoState | undefined): ChapterStep {
  if (video) return videoStep(video);
  const href = `/chapters/${chapter.id}`;
  if (chapter.status === "draft") return { label: "Chờ duyệt chương", tone: "warn", href, cta: "Duyệt" };
  if (chapter.status === "approved") return { label: "Đã duyệt", tone: "idle", href, cta: "Mở" };
  return { label: "Dàn ý", tone: "idle", href: null, cta: null };
}
