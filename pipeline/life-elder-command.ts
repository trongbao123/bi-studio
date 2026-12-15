import { loadSecrets } from "@/lib/secrets";
import { listLifeElderRewriteQueue, rewriteLifeElderQueue } from "./life-elder-rewrite";

/** Dispatch the owner’s queue operation without publishing unpublished drafts to public runner logs. */
export async function runLifeElderCommand(command: string): Promise<void> {
  if (command === "lifeelderrewrite:dry-run") {
    const queue = await listLifeElderRewriteQueue();
    const report = process.env.GITHUB_ACTIONS ? queue.map(({ videoId, chapterId, topicGroup }) => ({ videoId, chapterId, topicGroup })) : queue;
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (command !== "lifeelderrewrite:run") {
    throw new Error("Lệnh viết lại truyện đời không hợp lệ.");
  }

  await loadSecrets(true);
  const batch = await rewriteLifeElderQueue();
  console.log(`Đã giữ ${batch.held} truyện, viết xong ${batch.rewritten} truyện chờ duyệt.`);
  if (batch.errors.length) {
    const chapterIds = batch.errors.map(entry => entry.chapterId);
    throw new Error(`Viết lại chưa hoàn tất cho chương ${chapterIds.join(", ")}.`);
  }
}
