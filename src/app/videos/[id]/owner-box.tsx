"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { rerenderAction, retryPublishAction, type ActionState } from "@/app/actions";
import { approveVideo, returnVideo } from "@/app/studio/actions";
import { OwnerActionKind } from "./enums/OwnerActionKind.enum";
import { OwnerTone } from "./enums/OwnerTone.enum";
import type { OwnerBox, OwnerButton } from "./video-detail";

/** Viền và nhãn của hộp theo tình huống. */
const TONE_STYLE: Record<OwnerTone, { border: string; badge: string }> = {
  [OwnerTone.Waiting]: { border: "border-[#7c5cff]", badge: "bg-[var(--warn-bg,rgba(212,168,75,.16))] text-[#d4a84b]" },
  [OwnerTone.Blocked]: { border: "border-[#f05252]", badge: "bg-[var(--bad-bg,rgba(240,82,82,.16))] text-[#f87171]" },
  [OwnerTone.Machine]: { border: "border-[var(--border-strong,rgba(148,163,255,.24))]", badge: "bg-white/10 text-[#a9a8bd]" },
  [OwnerTone.Done]: { border: "border-[#4fb39a]", badge: "bg-[var(--ok-bg,rgba(79,179,154,.16))] text-[#4fb39a]" },
};

/** Nút chính: màu đặc, không gradient. */
const PRIMARY_CLASS = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--btn,#6a45f5)] px-4 text-base font-semibold text-white hover:bg-[#7a58f7] disabled:cursor-not-allowed disabled:opacity-60";

/** Nút phụ: có viền rõ. */
const SECONDARY_CLASS = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-strong,rgba(148,163,255,.24))] bg-transparent px-4 text-base font-semibold hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-60";

/** Hỏi lại trước khi dựng lại, vì việc này xếp hàng dựng từ đầu. */
const CONFIRM_RERENDER = "Dựng lại video này?";

/** Props của hộp Việc của bạn. */
interface OwnerBoxViewProps {
  /** Nội dung đã tính ở server. */
  box: OwnerBox;
  /** Video. */
  videoId: number;
  /** Bản xuất đang duyệt (long.mp4), null khi chưa có. */
  assetId: number | null;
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

/**
 * Hộp "Việc của bạn": nút chính, nút phụ, lối trả về. Nút khoá luôn kèm lý do ngay dưới.
 * @param props - nội dung hộp và video
 * @returns hộp
 */
export function OwnerBoxView({ box, videoId, assetId }: OwnerBoxViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionState>({});
  const [isReturning, setIsReturning] = useState(false);
  const style = TONE_STYLE[box.tone];

  const run = (action: () => Promise<ActionState>) => startTransition(async () => {
    const next = await action();
    setResult(next);
    if (next.ok) {
      router.refresh();
    }
  });

  const handlers: Record<OwnerActionKind, () => void> = {
    [OwnerActionKind.Approve]: () => run(() => approveVideo(videoId, assetId)),
    [OwnerActionKind.Rerender]: () => window.confirm(CONFIRM_RERENDER) && run(() => rerenderAction(videoId)),
    [OwnerActionKind.Republish]: () => run(() => retryPublishAction(videoId)),
    [OwnerActionKind.Link]: () => undefined,
  };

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
        {button.lockedReason && <p className="text-sm text-[#a9a8bd]">{button.lockedReason}</p>}
      </div>
    );
  };

  return (
    <section aria-label="Việc của bạn" className={`space-y-4 rounded-2xl border bg-[var(--panel,#12141f)] p-5 ${style.border}`}>
      <span className={`inline-block rounded-md px-2 py-0.5 text-sm font-semibold ${style.badge}`}>{box.badge}</span>
      <h2 className="text-[26px] font-bold leading-tight">{box.heading}</h2>
      <p className="text-base leading-relaxed">{box.body}</p>
      <div className="space-y-3">
        {box.primary && renderButton(box.primary, PRIMARY_CLASS)}
        {box.secondary && renderButton(box.secondary, SECONDARY_CLASS)}
      </div>
      {box.canReturn && (
        <div className="space-y-2">
          <button type="button" aria-expanded={isReturning} onClick={() => setIsReturning((open) => !open)} disabled={isPending} className="text-sm text-[#a9a8bd] underline underline-offset-4">
            Trả về kèm ghi chú
          </button>
          {isReturning && (
            <form className="flex gap-2" action={(form) => run(() => returnVideo(videoId, String(form.get("note") ?? ""), assetId))}>
              <input type="text" name="note" aria-label="Lý do trả lại" placeholder="Lý do trả lại" required disabled={isPending} />
              <button type="submit" disabled={isPending} className="shrink-0 rounded-lg border border-[var(--border-strong,rgba(148,163,255,.24))] px-3 text-sm">Gửi</button>
            </form>
          )}
        </div>
      )}
      {result.ok && <p role="status" className="text-sm text-[#4fb39a]">{result.ok}</p>}
      {result.error && <p role="alert" className="text-sm text-[#f87171]">{result.error}</p>}
    </section>
  );
}
