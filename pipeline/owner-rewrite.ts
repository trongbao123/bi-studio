import type { Chapter } from "@/db/schema";
import { acceptOwnerRewrite, commitOwnerRewrite, releaseOwnerRewrite, ownerRewriteInstruction, type OwnerRewriteContext, type OwnerRewriteRequest } from "@/lib/story/owner-feedback";
import { writeChapterStep } from "@/lib/story/service";
import { maxContinues } from "@/lib/story/prompts";
import { logChapterWritesExhausted, tryReserveChapterWrite, withChapterWriteSlot } from "@/lib/ai/chapter-write-quota";

/** Cổng của lượt kết thúc viết. */
type FinishedGate = Pick<Awaited<ReturnType<typeof writeChapterStep>>, "openingGate" | "warning">;

/** Bản nháp đã viết xong nhưng chưa qua cổng: giữ lại kèm cổng (blocked khi chỉ có cảnh báo) để chủ kênh duyệt, không bỏ token đã tiêu. */
function withHeldGate(draft: Chapter, finished: FinishedGate): Chapter {
  const gate = draft.openingGate ?? finished.openingGate;
  if (gate) {
    return { ...draft, openingGate: gate };
  }
  if (!finished.warning) {
    return draft;
  }

  return { ...draft, openingGate: { status: "blocked", reason: finished.warning } };
}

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

  const context: OwnerRewriteContext = { chapterId: request.chapterId, body: claim.body, targetWords: claim.targetWords, draft: { ...claim.source, status: "outline" } };
  try {
    await ownerRewriteInstruction.run(context, async () => {
      let progress = await withChapterWriteSlot(slot, () => writeChapterStep(request.chapterId, "start"));
      const limit = maxContinues(claim.targetWords);
      for (let step = 0; step < limit && !progress.enough; step++) {
        progress = await withChapterWriteSlot(slot, () => writeChapterStep(request.chapterId, "continue"));
      }
      const finished = await withChapterWriteSlot(slot, () => writeChapterStep(request.chapterId, "finish"));
      if (context.draft) {
        context.draft = withHeldGate(context.draft, finished);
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
