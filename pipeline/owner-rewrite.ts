import { OWNER_REWRITE_LOCK_NAMESPACE } from "@/lib/story/constants/owner-feedback.constant";
import { sql } from "drizzle-orm";
import { withReservedTransaction } from "@/db/transaction";
import { acceptOwnerRewrite, holdOwnerRewrite, ownerRewriteInstruction, type OwnerRewriteRequest } from "@/lib/story/owner-feedback";
import { writeChapterStep } from "@/lib/story/service";
import { maxContinues } from "@/lib/story/prompts";

/** Run the existing writer pipeline with the accepted note pinned for every step. */
export async function rewriteFromOwnerFeedback(request: OwnerRewriteRequest): Promise<void> {
  await withReservedTransaction(async connection => {
    const locked = await connection.execute(sql`select pg_try_advisory_xact_lock(${OWNER_REWRITE_LOCK_NAMESPACE},${request.chapterId}) as acquired`);
    if (!locked[0]?.acquired) throw new Error("Chương đang được viết lại.");

    const accepted = await acceptOwnerRewrite(request);
    if (!accepted) throw new Error("Góp ý đã dùng hoặc không còn là góp ý mới nhất.");

    try {
      await ownerRewriteInstruction.run({ chapterId: request.chapterId, body: accepted.body }, async () => {
        let result = await writeChapterStep(request.chapterId, "start");
        const limit = maxContinues(accepted.targetWords);
        for (let step = 0; step < limit && !result.enough; step++) {
          result = await writeChapterStep(request.chapterId, "continue");
        }
        await writeChapterStep(request.chapterId, "finish");
      });
    } finally {
      await holdOwnerRewrite(request.chapterId);
    }
  });
}

/** Decode the exact chapter and feedback identities dispatched by the chapter page. */
export async function runOwnerRewriteCommand(command: string): Promise<void> {
  const match = /^ownerrewrite:([1-9]\d*)\+([1-9]\d*)$/.exec(command);
  if (!match) {
    throw new Error("Lệnh góp ý viết lại không hợp lệ.");
  }

  const chapterId = Number(match[1]);
  const feedbackId = Number(match[2]);
  const validIdentity = Number.isSafeInteger(chapterId) && Number.isSafeInteger(feedbackId);
  if (!validIdentity) {
    throw new Error("ID không hợp lệ.");
  }

  await rewriteFromOwnerFeedback({ chapterId, feedbackId });
}
