"use client";

import { OWNER_FEEDBACK_MAX_LENGTH, OWNER_FEEDBACK_EDITOR_ROWS } from "@/lib/story/constants/owner-feedback.constant";
import { useState, useTransition } from "react";
import { saveChapterFeedbackAction, rewriteChapterWithFeedbackAction, type OwnerFeedbackResult } from "@/app/chapters/[id]/feedback-actions";

/** Save feedback before requesting an explicit owner rewrite. */
export function OwnerFeedbackForm({ chapterId }: { chapterId: number }) {
  const [pending, startTransition] = useTransition();
  const [body, setBody] = useState("");
  const dirty = body.length > 0;
  const [result, setResult] = useState<OwnerFeedbackResult | null>(null);

  return <div className="space-y-3">
    <form className="space-y-2" onSubmit={(event) => {
      event.preventDefault();
      startTransition(async () => {
        const saved = await saveChapterFeedbackAction({ chapterId, body });
        setResult(saved);
        if (saved.ok) setBody("");
      });
    }}>
      <label className="block" htmlFor={`feedback-${chapterId}`}>Góp ý cho AI</label>
      <textarea id={`feedback-${chapterId}`} name="body" required maxLength={OWNER_FEEDBACK_MAX_LENGTH} rows={OWNER_FEEDBACK_EDITOR_ROWS} value={body} onChange={(event) => setBody(event.target.value)} disabled={pending} className="w-full rounded-lg border border-border bg-surface-1 p-3 text-base focus:border-accent focus:outline-2 focus:outline-accent" />
      <button className="btn-secondary" disabled={pending}>Lưu góp ý</button>
    </form>
    <button className="btn-primary" disabled={pending || dirty} onClick={() => startTransition(async () => {
      setResult(await rewriteChapterWithFeedbackAction({ chapterId }));
    })}>AI viết lại theo góp ý</button>
    {dirty && <p className="text-sm text-muted">Lưu góp ý trước khi yêu cầu AI viết lại.</p>}
    {result && <p role={result.ok ? "status" : "alert"}>{result.message}</p>}
  </div>;
}
