import { CircleAlert } from "lucide-react";
import { MetadataHoldNotice } from "@/components/flow/metadata-hold-notice";
import { OwnerFeedback } from "@/components/owner-feedback";
import { RewriteHoldNotice } from "@/components/flow/rewrite-hold-notice";
import { availableVideoTools } from "@/lib/flow/video-tools";
import type { describeQcHold } from "@/lib/video-review";
import { PanelTools } from "../hub-client";
import { QcHoldNotice } from "../video-panel";
import type { VideoDetail } from "./load-video-detail";
import { describeReviewExtras } from "./video-detail";
import { FootballReviewNote } from "@/components/football-review-note";
import { hasOwnRenderer } from "@/lib/football/football-story";

/** Công cụ đã có nút riêng trong hộp Việc của bạn nên không lặp ở thẻ công cụ. */
const OWNER_BOX_TOOLS = ["rerender"] as const;

/** Thuộc tính các khối phụ của mặt duyệt. */
interface ReviewExtrasProps {
  /** Dữ liệu video đã gom. */
  detail: VideoDetail;
  /** Lý do QC giữ video. */
  hold: ReturnType<typeof describeQcHold>;
}

/**
 * Các khối phụ của mặt duyệt lấy từ panel cũ: cảnh báo biên tập mở đầu, thông báo chờ viết lại, lý do QC giữ,
 * lý do kịch bản bị giữ, ô góp ý viết lại và công cụ (Chấm QC lại…).
 * @param props - dữ liệu video và lý do giữ
 * @returns các khối, rỗng khi không có gì để hiện
 */
export async function ReviewExtras({ detail, hold }: ReviewExtrasProps) {
  const { panel, canApprove } = detail;
  const { card, longAssetId, slimRewriting, life } = panel;
  const owner = { genre: panel.genre, channel: card.channel };
  const hasExport = Boolean(longAssetId);
  const candidate = { ...owner, hasExport, status: card.status, uploadStatus: card.uploadStatus, youtubeVideoId: card.youtubeVideoId, slimRewriting, life };
  const tools = availableVideoTools(candidate);
  const ownRenderer = hasOwnRenderer(owner);
  const { elderOpeningWarning, editableChapter, scriptIssues } = panel;
  const isCompilation = Boolean(card.compilation);
  const extras = describeReviewExtras({ status: card.status, isCompilation, slimRewriting, elderOpeningWarning, editableChapter, scriptIssues, canApprove, tools });

  return (
    <div className="space-y-4">
      {extras.rewriteNotice && <RewriteHoldNotice />}
      {extras.elderWarning && (
        <p className="flex items-start gap-2 rounded-2xl border border-amber-400/35 px-4 py-3 text-base text-amber-100">
          <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <span><strong>Nhận xét biên tập mở đầu</strong> · {extras.elderWarning}</span>
        </p>
      )}
      {extras.scriptIssuesText && (
        <section aria-label="Vì sao chương bị giữ" className="space-y-1 rounded-2xl border border-amber-400/30 bg-amber-400/[.07] p-4">
          <h3 className="text-base font-bold text-amber-100">Vì sao chương bị giữ</h3>
          <p className="text-sm leading-relaxed">{extras.scriptIssuesText}</p>
        </section>
      )}
      <MetadataHoldNotice issues={panel.metadataIssues} />
      {detail.football && <FootballReviewNote review={detail.football} />}
      {extras.showHold && <QcHoldNotice hold={hold} canJump={hasExport} />}
      {extras.showFeedback && !ownRenderer && <OwnerFeedback chapterId={panel.chapterId} />}
      {extras.showTools && (
        <details className="rounded-2xl border border-border-strong bg-panel p-4">
          <summary className="cursor-pointer text-base font-bold">Thêm công cụ duyệt</summary>
          <div className="mt-3"><PanelTools videoId={card.id} tools={tools} hiddenTools={OWNER_BOX_TOOLS} /></div>
        </details>
      )}
    </div>
  );
}
