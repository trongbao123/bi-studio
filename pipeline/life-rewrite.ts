import { LIFE_ELDER_REWRITE_HOLD_STATUS } from "@/lib/story/constants/life-elder-rewrite.constant";
import { LifeElderRewriteRecoverySource } from "@/lib/story/enums/LifeElderRewriteRecoverySource.enum";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, videos, type Chapter } from "@/db/schema";
import { notify, WEB_URL } from "@/lib/notify";
import { hasUnresolvedOpeningGate, type writeChapterStep } from "@/lib/story/service";
import { metaPatchSql } from "./video-meta";

/** Khoá app_settings giữ bản truyện cũ trước khi viết lại — khôi phục bằng tay nếu bản mới tệ hơn. */
export const rewriteBackupKey = (chapterId: number) => `life_rewrite_backup:${chapterId}`;

type Progress = { steps?: Record<string, { state?: string }> } | null;

/** Video chưa dựng gì: không có bước tiến độ nào xong và chưa có tài sản (ảnh/giọng) nào. */
export function untouchedByRender(video: { progress: unknown; assets: unknown }): boolean {
  const steps = Object.values((video.progress as Progress)?.steps ?? {});
  const assets = video.assets as Record<string, unknown> | null;
  return !steps.some((step) => step?.state === "done") && (!assets || Object.keys(assets).length === 0);
}

/** Route legacy IDs through the same durable elder queue and daily budget; forced IDs grant no bypass. */
export async function rewriteLifeStories(targets: string[]): Promise<void> {
  const videoIds = targets.map(target => Number(target.replace(/^!/, "")));
  if (videoIds.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error("ID video viết lại không hợp lệ.");
  }

  const { rewriteLifeElderQueue } = await import("./life-elder-rewrite");
  const rewriteSummary = await rewriteLifeElderQueue({ videoIds });
  const errorChapterIds = rewriteSummary.errors.map(failure => failure.chapterId);
  console.log(JSON.stringify({ held: rewriteSummary.held, rewritten: rewriteSummary.rewritten, errorChapterIds }));
  if (errorChapterIds.length) {
    throw new Error(`Viết lại tuổi già chưa hoàn tất cho chương: ${errorChapterIds.join(", ")}.`);
  }
}

/** Đầu vào `settleRewrittenChapter`: chương vừa viết lại xong và kết quả lượt KẾT của nó. */
type SettleRewriteInput = { videoId: number; chapter: Pick<Chapter, "id" | "number">; done: Awaited<ReturnType<typeof writeChapterStep>> };

/** Legacy completion still retains the source behind explicit owner approval. */
export async function settleRewrittenChapter({ videoId, chapter, done }: SettleRewriteInput): Promise<string> {
  if (hasUnresolvedOpeningGate([done])) {
    const held = `⏸️ Viết lại truyện video #${videoId} (chương ${chapter.number}) chưa qua cổng kịch bản${done.warning ? ` — ${done.warning}` : ""} — GIỮ bản nháp, chưa dựng, chờ chủ kênh xem 👉 ${WEB_URL}/chapters/${chapter.id}`;
    await notify(held);
    return held;
  }
  await db().update(chapters).set({ status: "draft", updatedAt: new Date() }).where(eq(chapters.id, chapter.id));
  await db().update(videos).set({ status: LIFE_ELDER_REWRITE_HOLD_STATUS, meta: metaPatchSql({ slimRewriteAt: new Date().toISOString(), slimRewriting: true }) }).where(eq(videos.id, videoId));
  const line = `✍️ Viết lại truyện video #${videoId} (chương ${chapter.number}): ${done.words} từ${done.warning ? ` — ⚠ ${done.warning}` : ""}`;
  await notify(line);
  return line;
}

/** Recover only the explicitly selected chapter without spending another AI slot. */
export async function recoverLifeElderRewriteCommand(command: string): Promise<void> {
  const match = /^lifeelderrewrite:recover-(current|backup):([1-9]\d*)$/.exec(command);
  const chapterId = Number(match?.[2]);
  if (!match || !Number.isSafeInteger(chapterId)) {
    throw new Error("Lệnh chọn lại nguồn viết lại không hợp lệ.");
  }

  const { recoverLifeElderRewrite } = await import("./life-elder-rewrite-store");
  const source = match[1] === LifeElderRewriteRecoverySource.Backup ? LifeElderRewriteRecoverySource.Backup : LifeElderRewriteRecoverySource.Current;
  await recoverLifeElderRewrite({ chapterId, source });
  console.log(JSON.stringify({ chapterId, recovered: true, source }));
}
