import { LifeElderRewriteRecoverySource } from "@/lib/story/enums/LifeElderRewriteRecoverySource.enum";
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
