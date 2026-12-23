import { OwnerFeedback } from "@/components/owner-feedback";
import { CircleAlert, ExternalLink, Film, Grid2x2, TriangleAlert, Workflow } from "lucide-react";
import Link from "next/link";
import { assetUrl } from "@/lib/asset-url";
import { channelName } from "@/lib/channel-filter";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { availableVideoTools } from "@/lib/flow/video-tools";
import { reviewScores } from "@/lib/home-queries";
import { videoPanel } from "@/lib/studio";
import { videoEditorHref } from "@/lib/studio/editor-href";
import { videoTitle } from "@/components/studio-cards";
import { describeQcHold, REVIEW_STATUSES } from "@/lib/video-review";
import { RewriteHoldNotice } from "@/components/flow/rewrite-hold-notice";
import { PanelActions, PanelTools } from "./hub-client";
import { QcJumpButton } from "./panel-sheet";
import { PanelShorts } from "./panel-shorts";
import { ScoreTile } from "./score-chips";
import { MetadataHoldNotice } from "@/components/flow/metadata-hold-notice";
import { classifyVideoError, METADATA_HOLD_CLASS, QC_REVIEW_CLASS } from "./video-error";
import { STAGE, formatDuration } from "./video-row";
import { FootballReviewNote } from "@/components/football-review-note";
import { decidePanelActions } from "./panel-decision";

const VN_TIME: Intl.DateTimeFormatOptions = { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" };
const PERCENT_SCALE = 100;

/** Panel phải của trang Video: xem bản xuất + thông tin + đúng các thao tác hợp lệ với trạng thái hiện tại. */
export async function VideoPanel({ id }: { id: number }) {
  const panel = await videoPanel(id);
  if (!panel) return <p className="rounded-lg border border-border bg-surface-1 p-5 text-sm text-muted">Không tìm thấy video #{id}.</p>;
  const { card: video, life, slimRewriting, longAssetId, qcScore, qcEngine, qcAiUnavailable, cpuBudgetExhausted, qcIssues, uploadError, updatedAt, shorts } = panel;
  const scores = (await reviewScores([video.id])).get(video.id);
  const stage = STAGE[video.status];
  const title = videoTitle(video);
  const poster = video.ytThumb ?? (video.hasThumb ? assetUrl(video.id, video.thumbFile, video.thumbVersion) : undefined);
  const { owner, review, canApprove, discards, canRepublish, offersFeedback, published } = await decidePanelActions(panel);
  const hold = canApprove ? describeQcHold({ score: qcScore, passScore: (await loadQcThresholds()).pass, aiUnavailable: qcAiUnavailable, cpuBudgetExhausted, issues: qcIssues }) : null;
  const tools = availableVideoTools({ hasExport: Boolean(longAssetId), status: video.status, uploadStatus: video.uploadStatus, youtubeVideoId: video.youtubeVideoId, slimRewriting, life, ...owner });
  const error = video.error || (video.uploadStatus === "failed" ? uploadError : null);
  const facts: [string, string][] = [
    ["Truyện", video.seriesTitle],
    ["Kênh", channelName(video.channel)],
    ["Chương", video.compilation ? `${video.compilation.from}–${video.compilation.to}` : `${video.chapterNo} · ${video.chapterTitle}`],
    ["Thời lượng", formatDuration(video.durationSec) ?? "—"],
    ...(qcEngine ? [["Máy chấm QC", qcEngine === "cpu" ? "CPU runner" : "Kaggle"]] as [string, string][] : []),
    ...(qcScore !== null ? [["Điểm QC", String(Math.round(qcScore * 10) / 10)] as [string, string]] : []),
    ...(video.publishAt ? [[published ? "Đăng lúc" : "Hẹn đăng", new Date(video.publishAt).toLocaleString("vi-VN", VN_TIME)] as [string, string]] : []),
    ["Cập nhật", new Date(updatedAt).toLocaleString("vi-VN", VN_TIME)],
  ];

  return (
    <article className="overflow-hidden border-border bg-surface-1 lg:rounded-lg lg:border">
      {longAssetId && <div className="aspect-video bg-black">
        <Media videoId={video.id} assetId={longAssetId} poster={poster} />
      </div>}
      <div className="space-y-4 p-4 max-lg:space-y-5 max-lg:pb-36">
        <header className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm lg:text-xs">
            <span className={`rounded-full px-2.5 py-0.5 font-medium lg:rounded lg:px-1.5 ${stage.chip}`}>
              {stage.label}{video.pct != null ? ` ${Math.round(video.pct * PERCENT_SCALE)}%` : ""}
            </span>
            <span className="text-muted">#{video.id}</span>
            {video.ytPrivacy && <span className="text-muted">· {video.ytPrivacy}</span>}
          </div>
          <h2 className="text-xl font-bold leading-snug lg:text-base lg:font-semibold">{title}</h2>
          {video.live && <p className="text-xs text-cyan-300">{video.live}</p>}
        </header>

        {slimRewriting && <RewriteHoldNotice />}

        {REVIEW_STATUSES.includes(video.status) && panel.elderOpeningWarning && (
          <p className="rounded-lg border border-amber-400/35 px-4 py-3 text-sm text-amber-100">
            <strong>Nhận xét biên tập mở đầu</strong> · {panel.elderOpeningWarning}
          </p>
        )}

        {review && <FootballReviewNote review={review} />}

        {hold && <QcHoldNotice hold={hold} canJump={Boolean(longAssetId)} />}

        {panel.editableChapter && (
          <section className="space-y-3 rounded-xl border border-amber-400/30 bg-amber-400/[.07] p-4">
            <h3 className="font-semibold text-amber-100">Chưa dựng được video</h3>
            <p className="text-sm leading-relaxed">{panel.scriptIssues?.join(" ") || error || "Kiểm tra nội dung chương trước khi dựng lại."}</p>
            <Link href={`/chapters/${panel.chapterId}#edit-held`} className="btn-primary flex min-h-11 items-center justify-center">
              Sửa chương và dựng lại
            </Link>
          </section>
        )}

        {showsErrorNotice(panel, error, Boolean(hold)) && error && <ErrorNotice message={error} />}

        <div className="flex gap-3">
          {longAssetId && <ScoreTile label="Điểm QC" value={scores?.qc ?? null} />}
          <ScoreTile label="Lần chấm kịch bản gần nhất" value={scores?.doctor ?? null} />
        </div>

        <MetadataHoldNotice issues={panel.metadataIssues} />

        {/* Key riêng từng khối: hai con anh em cùng key={video.id} làm router.refresh nhân bản cụm nút (RCA PANEL-DUP-KEY). */}
        <PanelActions
          key={`actions-${video.id}`}
          videoId={video.id}
          assetId={longAssetId}
          metadataIssues={panel.metadataIssues}
          canApprove={canApprove}
          canRerender={!panel.editableChapter && tools.includes("rerender")}
          canRepublish={canRepublish}
          discards={discards}
          canRequc={tools.includes("requc")}
        />

        {!panel.editableChapter && <PanelTools key={`tools-${video.id}`} videoId={video.id} tools={tools} />}

        {offersFeedback && <OwnerFeedback chapterId={panel.chapterId} />}

        <PanelShorts shorts={shorts} legacyShortId={video.youtubeShortId} />

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm lg:gap-y-1.5 lg:text-xs">
          {facts.map(([k, v]) => (
            <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="min-w-0 truncate" title={v}>{v}</dd></div>
          ))}
        </dl>

        <nav className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-sm lg:flex lg:flex-wrap lg:gap-1.5 lg:text-xs" aria-label="Mở công cụ">
          <Link href={`/videos/${video.id}`} className="btn-secondary inline-flex items-center justify-center gap-1.5 !px-2.5 !py-1 max-lg:!min-h-12 lg:justify-start"><Workflow className="size-3.5" aria-hidden="true" /> Tiến trình</Link>
          <Link href={`/studio/pipeline/${video.id}`} className="btn-secondary inline-flex items-center justify-center gap-1.5 !px-2.5 !py-1 max-lg:!min-h-12 lg:justify-start"><Grid2x2 className="size-3.5" aria-hidden="true" /> Phân cảnh</Link>
          <Link href={videoEditorHref({ videoId: video.id, life })} className="btn-secondary inline-flex items-center justify-center gap-1.5 !px-2.5 !py-1 max-lg:!min-h-12 lg:justify-start"><Film className="size-3.5" aria-hidden="true" /> Dựng phim</Link>
          {video.youtubeVideoId && (
            <a href={`https://studio.youtube.com/video/${video.youtubeVideoId}/edit`} target="_blank" rel="noreferrer" className="btn-secondary inline-flex items-center justify-center gap-1.5 !px-2.5 !py-1 max-lg:!min-h-12 lg:justify-start">
              <ExternalLink className="size-3.5" aria-hidden="true" /> YouTube Studio
            </a>
          )}
        </nav>
      </div>
    </article>
  );
}

/**
 * Lý do đã có khối riêng (QC giữ, metadata chưa đạt) thì không lặp trong khung lỗi.
 * @param panel - chương sửa được và lỗi metadata của video
 * @param error - lỗi đang lưu
 * @param hasHold - đã hiện khối "Vì sao bị giữ"
 * @returns còn cần khung lỗi
 */
function showsErrorNotice(panel: { editableChapter: boolean; metadataIssues: readonly string[] | null }, error: string | null, hasHold: boolean): boolean {
  if (panel.editableChapter || !error) {
    return false;
  }

  const { id } = classifyVideoError(error);
  const hasIssues = Boolean(panel.metadataIssues?.length);
  const shownElsewhere = new Set([hasHold && QC_REVIEW_CLASS, hasIssues && METADATA_HOLD_CLASS]);

  return !shownElsewhere.has(id);
}

/** Lỗi: nhãn + cách sửa tiếng Việt là dòng chính; chuỗi gốc kỹ thuật gập trong "Chi tiết lỗi gốc". */
function ErrorNotice({ message }: { message: string }) {
  const cls = classifyVideoError(message);
  const review = cls.id === QC_REVIEW_CLASS || cls.id === METADATA_HOLD_CLASS;
  const Icon = review ? TriangleAlert : CircleAlert;
  const tone = review ? "border-amber-400/30 bg-amber-500/10 text-amber-100" : "border-danger/30 bg-danger/10 text-red-200";
  return (
    <div role={review ? "status" : "alert"} className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${tone}`}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold">{cls.label}</p>
        <p className="text-xs">{cls.fix}.</p>
        <details className="text-xs opacity-90">
          <summary className="cursor-pointer py-1">Chi tiết lỗi gốc</summary>
          <p className="mt-1 whitespace-pre-wrap break-words">{message}</p>
        </details>
      </div>
    </div>
  );
}

/**
 * "Vì sao bị giữ": điểm so với ngưỡng, nguyên nhân AI chưa chấm, vài lỗi đầu (bấm để player nhảy tới giây đó).
 * @param props - lý do giữ và có bản xuất để nhảy tới không
 * @returns khối lý do giữ
 */
export function QcHoldNotice({ hold, canJump }: { hold: ReturnType<typeof describeQcHold>; canJump: boolean }) {
  const hiddenIssues = hold.totalIssues - hold.issues.length;
  const hasReason = hold.belowThreshold || hold.aiNote || hold.issues.length > 0;
  return (
    <section aria-label="Vì sao bị giữ" className="space-y-1.5 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-base text-amber-100">
      <h3 className="text-lg font-bold">Vì sao bị giữ</h3>
      <p className="text-sm">{hold.scoreLine}{hold.belowThreshold ? " — thấp hơn ngưỡng" : ""}</p>
      {hold.aiNote && <p className="text-sm">{hold.aiNote}. Chủ kênh cần xem bản xuất trước khi duyệt.</p>}
      {!hasReason && <p className="text-sm">QC không ghi lý do cụ thể — xem bản xuất rồi quyết định.</p>}
      {hold.issues.length > 0 && (
        <ul className="divide-y divide-amber-400/15 text-sm">
          {hold.issues.map((issue) => {
            const body = (
              <>
                <span className="shrink-0 rounded bg-black/25 px-1.5 py-0.5 tabular-nums">{issue.time}</span>
                <span className="min-w-0 break-words">{issue.major ? <b className="font-semibold">Nghiêm trọng · </b> : null}{issue.note}</span>
              </>
            );
            return <li key={`${issue.at}-${issue.note}`}>{canJump ? <QcJumpButton at={issue.at}>{body}</QcJumpButton> : <div className="flex items-start gap-2 py-2">{body}</div>}</li>;
          })}
        </ul>
      )}
      {hiddenIssues > 0 && <p className="text-sm">…và {hiddenIssues} lỗi khác.</p>}
    </section>
  );
}

/** Player bản xuất long.mp4; chưa có thì ảnh bìa; chưa có cả bìa thì chữ báo. */
function Media({ videoId, assetId, poster }: { videoId: number; assetId: number | null; poster: string | undefined }) {
  if (assetId) return (
    <video key={assetId} data-qc-player controls preload="none" poster={poster} className="size-full" src={`/api/videos/${videoId}/long.mp4?v=${assetId}`}>
      <track kind="captions" />
    </video>
  );
  // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube hoặc GitHub Release qua redirect
  if (poster) return <img src={poster} alt="" className="size-full object-cover opacity-80" />;
  return <div className="grid size-full place-items-center text-xs text-muted">Chưa có bản xuất</div>;
}
