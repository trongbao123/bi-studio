"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { returnVideo, returnVideoWithNotes } from "@/app/studio/actions";
import { FootballDiscardConfirm } from "@/components/football-discard";
import { DISCARD_LABEL } from "@/lib/football/constants/review.constant";
import { composeReturnNote, returnNoteTooLong } from "@/lib/storyboard/return-notes";
import { MAX_RETURN_NOTE_CHARS } from "@/lib/storyboard/constants/storyboard.constant";
import { OwnerActionKind } from "./enums/OwnerActionKind.enum";
import { OwnerTone } from "./enums/OwnerTone.enum";
import { useOwnerActions } from "./owner-actions";
import type { SegmentNote } from "./timeline/timeline-data";
import type { OwnerBox, OwnerButton } from "./video-detail";

/** Viền và nhãn của hộp theo tình huống. */
const TONE_STYLE: Record<OwnerTone, { border: string; badge: string }> = {
  [OwnerTone.Waiting]: { border: "border-accent", badge: "bg-warn-bg text-gold" },
  [OwnerTone.Blocked]: { border: "border-danger", badge: "bg-bad-bg text-danger" },
  [OwnerTone.Machine]: { border: "border-border-strong", badge: "bg-white/10 text-muted" },
  [OwnerTone.Done]: { border: "border-jade", badge: "bg-ok-bg text-jade" },
};

/** Nút chính: màu đặc, không gradient. */
const PRIMARY_CLASS = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-btn px-4 text-base font-semibold text-[var(--ui-cta-fg,#1b1208)] hover:bg-[var(--btn-hover)] disabled:cursor-not-allowed disabled:opacity-60";

/** Nút phụ: có viền rõ. */
const SECONDARY_CLASS = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-border-strong bg-transparent px-4 text-base font-semibold hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-60";

/** Props của hộp Việc của bạn. */
interface OwnerBoxViewProps {
  /** Nội dung đã tính ở server. */
  box: OwnerBox;
  /** Video. */
  videoId: number;
  /** Bản xuất đang duyệt (long.mp4), null khi chưa có. */
  assetId: number | null;
  /** Ghi chú theo đoạn đã gõ ở dải thời gian; có ghi chú thì Trả về gửi kèm mốc giờ. */
  notes?: SegmentNote[];
}

/**
 * Nút mở trang; địa chỉ ngoài (YouTube) mở tab mới.
 * @param props - nút
 * @returns liên kết trông như nút
 */
function LinkButton({ button, className }: { button: OwnerButton; className: string }) {
  const href = button.href ?? "";
  const isExternal = href.startsWith("http");
  if (isExternal) {
    return <a href={href} target="_blank" rel="noreferrer" className={className}>{button.label}<ExternalLink className="size-4" aria-hidden="true" /></a>;
  }

  return <Link href={href} className={className}>{button.label}</Link>;
}

/** Props của khối trả về kèm ghi chú theo đoạn. */
interface NotesReturnFormProps {
  /** Ghi chú các đoạn, theo thứ tự thời gian. */
  notes: SegmentNote[];
  /** Đang gửi một việc. */
  isPending: boolean;
  /** Gửi trả về. */
  onSubmit: () => void;
}

/**
 * Tóm tắt các ghi chú theo đoạn sắp gửi, đếm ký tự và chặn gửi khi vượt giới hạn.
 *
 * @param props - ghi chú, trạng thái gửi, hàm gửi
 * @returns khối tóm tắt kèm nút gửi
 */
function NotesReturnForm({ notes, isPending, onSubmit }: NotesReturnFormProps) {
  const composed = composeReturnNote(notes);
  const isTooLong = returnNoteTooLong(composed);

  return (
    <div className="space-y-2">
      <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3 text-sm">{composed}</pre>
      <p className={`text-sm tabular-nums ${isTooLong ? "text-danger" : "text-muted"}`}>
        {composed.length}/{MAX_RETURN_NOTE_CHARS} ký tự{isTooLong ? ". Quá dài, hãy rút gọn bớt ghi chú." : ""}
      </p>
      <button type="button" onClick={onSubmit} disabled={isPending || isTooLong} className="rounded-lg border border-border-strong px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60">
        Trả về kèm {notes.length} ghi chú
      </button>
    </div>
  );
}

/**
 * Hộp "Việc của bạn": nút chính, nút phụ, lối trả về. Nút khoá luôn kèm lý do ngay dưới.
 * @param props - nội dung hộp và video
 * @returns hộp
 */
export function OwnerBoxView({ box, videoId, assetId, notes = [] }: OwnerBoxViewProps) {
  const { run, handlers, isPending, result } = useOwnerActions({ videoId, assetId, thumbnailId: null, metadataIssues: box.metadataIssues });
  const [isReturning, setIsReturning] = useState(false);
  const style = TONE_STYLE[box.tone];
  const hasNotes = notes.length > 0 && !box.discards;
  const returnLabel = box.discards ? DISCARD_LABEL : "Trả về kèm ghi chú";
  const showsDiscard = isReturning && box.discards;
  const showsNoteForm = isReturning && !box.discards && !hasNotes;
  const discard = (note: string) => run(() => returnVideo(videoId, note, assetId));

  const renderButton = (button: OwnerButton, className: string) => {
    if (button.kind === OwnerActionKind.Link) {
      return <LinkButton button={button} className={className} />;
    }

    const isLocked = button.lockedReason !== null;

    return (
      <div className="space-y-1">
        <button type="button" disabled={isPending || isLocked} aria-disabled={isLocked} onClick={handlers[button.kind]} className={className}>
          {isPending && !isLocked ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}{button.label}
        </button>
        {button.lockedReason && <p className="text-sm text-muted">{button.lockedReason}</p>}
      </div>
    );
  };

  return (
    <section aria-label="Việc của bạn" className={`space-y-4 rounded-2xl border bg-panel p-5 ${style.border}`}>
      <span className={`inline-block rounded-md px-2 py-0.5 text-sm font-semibold ${style.badge}`}>{box.badge}</span>
      <h2 className="text-[26px] font-bold leading-tight">{box.heading}</h2>
      <p className="text-base leading-relaxed">{box.body}</p>
      <div className="space-y-3">
        {box.primary && renderButton(box.primary, PRIMARY_CLASS)}
        {box.secondary && renderButton(box.secondary, SECONDARY_CLASS)}
      </div>
      {box.canReturn && (
        <div className="space-y-2">
          {!hasNotes && <button type="button" aria-expanded={isReturning} onClick={() => setIsReturning((open) => !open)} disabled={isPending} className="text-sm text-muted underline underline-offset-4">
            {returnLabel}
          </button>}
          {hasNotes && <NotesReturnForm notes={notes} isPending={isPending} onSubmit={() => run(() => returnVideoWithNotes(videoId, notes, assetId))} />}
          {showsDiscard && <FootballDiscardConfirm pending={isPending} onCancel={() => setIsReturning(false)} onConfirm={discard} />}
          {showsNoteForm && (
            <form className="flex gap-2" action={(form) => run(() => returnVideo(videoId, String(form.get("note") ?? ""), assetId))}>
              <input type="text" name="note" aria-label="Lý do trả lại" placeholder="Lý do trả lại, hoặc ghi chú từng đoạn ở dải thời gian" required disabled={isPending} />
              <button type="submit" disabled={isPending} className="shrink-0 rounded-lg border border-border-strong px-3 text-sm">Gửi</button>
            </form>
          )}
        </div>
      )}
      {result.ok && <p role="status" className="text-sm text-jade">{result.ok}</p>}
      {result.error && <p role="alert" className="text-sm text-danger">{result.error}</p>}
    </section>
  );
}
