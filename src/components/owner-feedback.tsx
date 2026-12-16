import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapterFeedback } from "@/db/schema";
import { OwnerFeedbackForm } from "./owner-feedback-form";

/** Show the original feedback history in newest-first order. */
export async function OwnerFeedback({ chapterId }: { chapterId: number }) {
  const history = await db().select({ id: chapterFeedback.id, body: chapterFeedback.body, createdAt: chapterFeedback.createdAt, usedAt: chapterFeedback.usedAt,
    rejected: sql<boolean>`exists (select 1 from app_settings where key=concat('ownerRewriteRejected:',${chapterFeedback.chapterId},':',${chapterFeedback.id}))` }).from(chapterFeedback).where(eq(chapterFeedback.chapterId, chapterId))
    .orderBy(desc(chapterFeedback.createdAt), desc(chapterFeedback.id));
  return <section className="glass space-y-4 rounded-xl p-4" aria-label="Góp ý chủ kênh">
    <h2 className="text-lg font-semibold">Góp ý chủ kênh</h2>
    <OwnerFeedbackForm chapterId={chapterId} />
    <ol className="space-y-3">{history.map((feedback) => <li key={feedback.id} className="border-t border-border pt-3">
      <p className="whitespace-pre-wrap break-words">{feedback.body}</p>
      <p className="text-xs text-muted">{feedback.createdAt.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · {feedback.usedAt ? "Đã dùng" : "Chưa dùng"}</p>
      {feedback.rejected && <p className="text-sm">Yêu cầu viết lại bị từ chối vì đã có góp ý mới hơn.</p>}
    </li>)}</ol>
  </section>;
}
