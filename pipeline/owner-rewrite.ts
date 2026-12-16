import { acceptOwnerRewrite, commitOwnerRewrite, releaseOwnerRewrite, ownerRewriteInstruction, type OwnerRewriteContext, type OwnerRewriteRequest } from "@/lib/story/owner-feedback";
import { writeChapterStep } from "@/lib/story/service";
import { maxContinues } from "@/lib/story/prompts";
import { logChapterWritesExhausted, tryReserveChapterWrite, withChapterWriteSlot } from "@/lib/ai/chapter-write-quota";

/** Run the existing writer pipeline with the accepted note pinned for every step. */
export async function rewriteFromOwnerFeedback(request: OwnerRewriteRequest): Promise<void> {
  const claim = await acceptOwnerRewrite(request);
  if (!claim) {
    throw new Error("Góp ý đã dùng hoặc không còn là góp ý mới nhất.");
  }

  const slot = await tryReserveChapterWrite(request.chapterId);
  if (!slot) {
    await releaseOwnerRewrite(request.chapterId, claim.token);
    await logChapterWritesExhausted();
    return;
  }

  const context: OwnerRewriteContext = { chapterId: request.chapterId, body: claim.body, draft: { ...claim.source, status: "outline" } };
  try {
    await ownerRewriteInstruction.run(context, async () => {
      let progress = await withChapterWriteSlot(slot, () => writeChapterStep(request.chapterId, "start"));
      const limit = maxContinues(claim.targetWords);
      for (let step = 0; step < limit && !progress.enough; step++) {
        progress = await withChapterWriteSlot(slot, () => writeChapterStep(request.chapterId, "continue"));
      }
      const finished = await withChapterWriteSlot(slot, () => writeChapterStep(request.chapterId, "finish"));
      const failedReview = finished.openingGate || finished.blocked || finished.warning;
      if (failedReview) {
        throw new Error(finished.warning ?? "Bản viết lại chưa qua kiểm duyệt.");
      }
    });
    if (!context.draft || !await commitOwnerRewrite(request, claim, context.draft)) {
      throw new Error("Góp ý đã dùng hoặc không còn là góp ý mới nhất.");
    }
  } catch (error) {
    await releaseOwnerRewrite(request.chapterId, claim.token);
    throw error;
  }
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
