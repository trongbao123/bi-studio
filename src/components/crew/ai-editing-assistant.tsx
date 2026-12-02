"use client";

import { Sparkles } from "lucide-react";
import { useContext, useState, useTransition } from "react";
import { decideAssistantProposal } from "@/app/studio/edit/assistant-actions";
import type { AssistantCommand } from "@/lib/crew/ai-editing";
import type { loadAssistantView } from "@/lib/crew/ai-editing-store";
import { AiEditingContext } from "./ai-editing-context";

type AssistantProps = {
  videoId: number;
  assetId: number;
  readOnly: boolean;
  view: Awaited<ReturnType<typeof loadAssistantView>>;
};

const SECONDS_PER_MINUTE = 60;
const DECISION_MESSAGES = {
  apply: "Đã thêm vào nháp timeline.",
  reject: "Đã từ chối đề xuất.",
  undo: "Đã hoàn tác trong nháp.",
} satisfies Record<AssistantCommand, string>;

function timeLabel(seconds: number): string {
  return [Math.floor(seconds / SECONDS_PER_MINUTE), Math.floor(seconds % SECONDS_PER_MINUTE)].map((part) => String(part).padStart(2, "0")).join(":");
}

/** Display export-pinned QC observations and persist the available decisions. */
export function AiEditingAssistant({ videoId, assetId, readOnly, view }: AssistantProps) {
  const editor = useContext(AiEditingContext);
  const [isPending, startTransition] = useTransition();
  const [previewId, setPreviewId] = useState<string>();
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const decisionsDisabled = !editor || readOnly || isPending || editor.draftDirty || editor.editorBusy;

  function decide(proposalId: string, command: AssistantCommand) {
    if (!editor || decisionsDisabled) return;
    setFeedback(undefined);
    if (command !== "reject") editor.setAssistantPending(true);
    startTransition(async () => {
      try {
        const savedDecision = await decideAssistantProposal({
          videoId, sourceAssetId: assetId, proposalId, expectedDraft: view.fingerprint, command,
        });
        if ("error" in savedDecision) {
          setFeedback({ error: true, text: savedDecision.error ?? "Không lưu được quyết định chỉnh sửa AI." });
          return;
        }
        if (command !== "reject") editor.adoptAssistantDraft(savedDecision.ops);
        setFeedback({
          error: false,
          text: DECISION_MESSAGES[command],
        });
      } catch {
        setFeedback({ error: true, text: "Không lưu được quyết định chỉnh sửa AI." });
      } finally {
        if (command !== "reject") editor.setAssistantPending(false);
      }
    });
  }

  return (
    <section aria-label="AI Editing Assistant" className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-3">
      <header className="flex items-start gap-2">
        <Sparkles aria-hidden="true" className="mt-0.5 size-4 text-gold" />
        <div>
          <h2 className="text-sm font-semibold">AI Editing Assistant</h2>
          <p className="text-xs text-muted">{view.proposals.length} đề xuất từ QC của bản xuất #{assetId}</p>
        </div>
      </header>
      {!view.proposals.length && <p className="text-xs text-muted">Chưa có đề xuất QC gắn với bản xuất này.</p>}
      {editor?.draftDirty && view.proposals.length > 0 && <p className="text-xs text-muted">Lưu nháp timeline để xử lý đề xuất.</p>}
      {feedback && <p role={feedback.error ? "alert" : "status"} className="text-xs text-muted">{feedback.text}</p>}
      {view.proposals.length > 0 && (
        <ul className="max-h-96 space-y-2 overflow-y-auto">
          {view.proposals.map(({ id, issue, canApply, canUndo, outcome }) => (
            <li key={id} className="space-y-2 rounded-lg border border-white/10 p-2 text-xs">
              <div className="flex flex-wrap justify-between gap-1">
                <span className="font-semibold text-gold">QC</span>
                <span className="tabular-nums text-muted">{timeLabel(issue.at)}–{timeLabel(issue.until)}</span>
              </div>
              <p>{issue.note}</p>
              <p className="text-muted">{issue.suggestion}</p>
              {previewId === id && <p role="status" className="text-muted">Đang xem vị trí lỗi trên bản xuất #{assetId}.</p>}
              {outcome && <p className="text-muted">{outcome === "applied" ? "Đã áp dụng vào nháp" : "Đã từ chối"}</p>}
              {!outcome && !canApply && <p className="text-muted">Cần chỉnh thủ công</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-secondary" disabled={!editor} onClick={() => {
                  editor?.seekToAbsolute(issue.at);
                  setPreviewId(id);
                }}>Xem trước</button>
                {!outcome && <button type="button" className="btn-secondary" disabled={decisionsDisabled} onClick={() => decide(id, "reject")}>Từ chối</button>}
                {!outcome && canApply && <button type="button" className="btn-primary" disabled={decisionsDisabled} onClick={() => decide(id, "apply")}>Áp dụng</button>}
                {outcome === "applied" && <button type="button" className="btn-secondary" disabled={decisionsDisabled || !canUndo} onClick={() => decide(id, "undo")}>Hoàn tác</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
