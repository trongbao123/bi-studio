import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { videos } from "@/db/schema";
import { dispatchPublish } from "@/lib/story/videos";

type PublishReservation = { videoId: number; reviewedAssetId?: number };

/** Reserve the video once before dispatching its publishing workflow. */
export async function reserveVideoPublish({ videoId, reviewedAssetId }: PublishReservation): Promise<string> {
  // Giữ chỗ nguyên tử: bấm 2 lần hay đang đăng dở thì không chạy thêm job (tránh upload trùng).
  const claimed = await db()
    .update(videos)
    .set({ uploadStatus: "uploading", uploadError: null })
    .where(and(
      eq(videos.id, videoId), eq(videos.status, "ready"), isNull(videos.youtubeVideoId),
      inArray(videos.uploadStatus, ["none", "failed"]),
      reviewedAssetId === undefined ? undefined : sql`${videos.assets}->>'long.mp4' = ${String(reviewedAssetId)}`,
    ))
    .returning({ id: videos.id });
  if (!claimed.length) {
    const reason = reviewedAssetId === undefined
      ? "Không đăng được: video chưa render xong, đang đăng, hoặc đã có trên YouTube."
      : "Không đăng được. Bản xuất có thể đã đổi hoặc video đang được xử lý.";
    throw new Error(reason);
  }
  const fail = (msg: string) => db().update(videos).set({ uploadStatus: "failed", uploadError: msg }).where(eq(videos.id, videoId));
  try {
    if (!(await dispatchPublish(videoId))) {
      await fail("Chưa cấu hình GH_TOKEN/GH_REPO trên Vercel — không gọi được GitHub Actions.");
      throw new Error("Chưa cấu hình GH_TOKEN/GH_REPO trên Vercel.");
    }
  } catch (e) {
    await fail(e instanceof Error ? e.message : String(e));
    throw e;
  }
  revalidatePath("/videos", "layout");
  return "Đang đăng lên YouTube…";
}
