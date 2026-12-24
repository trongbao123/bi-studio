import { CircleAlert, ExternalLink, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { CoverImage } from "@/app/_home/cover-image";
import { FootballReviewNote } from "@/components/football-review-note";
import { MetadataHoldNotice } from "@/components/flow/metadata-hold-notice";
import { RewriteHoldNotice } from "@/components/flow/rewrite-hold-notice";
import { OwnerFeedback } from "@/components/owner-feedback";
import { channelName } from "@/lib/channel-filter";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { availableVideoTools } from "@/lib/flow/video-tools";
import { type ReviewScores, reviewScores } from "@/lib/home-queries";
import { type VideoCard, videoPanel, type VideoPanelData } from "@/lib/studio";
import { TONE_COLOR } from "@/lib/studio/constants/metric-tone.constant";
import { videoEditorHref } from "@/lib/studio/editor-href";
import { readVideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { describeQcHold, REVIEW_STATUSES } from "@/lib/video-review";
import { readStatsSnapshot } from "@/lib/youtube-stats";
import { FAILED_UPLOAD_STATUS, RERENDER_TOOL } from "./[id]/constants/video-detail.constant";
import { RenderStatus } from "./[id]/timeline/enums/RenderStatus.enum";
import { STATUS_LABELS } from "./constants/video-hub.constant";
import { PanelActions, PanelTools } from "./hub-client";
import { durationText, hubThumb, hubTitle, type HubWhen, metricsOf, whenText } from "./hub-row";
import { QcJumpButton } from "./panel-sheet";
import { decidePanelActions } from "./panel-decision";
import { PanelShorts } from "./panel-shorts";
import { classifyVideoError, METADATA_HOLD_CLASS, QC_REVIEW_CLASS } from "./video-error";
import { WideDetails } from "./wide-details";

const VN_TIME: Intl.DateTimeFormatOptions = { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" };

/** Cỡ icon trong khung chi tiết. */
const ICON_SIZE = 18;

/** Điểm hiện một chữ số thập phân. */
const SCORE_DECIMALS = 10;

/** Phần trăm của tiến độ 0–1. */
const PERCENT = 100;

/** Trạng thái còn trong tay máy. */
const MACHINE_STATUSES: readonly VideoCard["status"][] = [RenderStatus.Queued, RenderStatus.Rendering];

/** Tên máy chấm QC. */
const QC_ENGINE_LABELS: Record<NonNullable<VideoPanelData["qcEngine"]>, string> = { cpu: "Máy GitHub", kaggle: "Kaggle" };

/**
 * @param iso - thời điểm
 * @returns ngày giờ Việt Nam
 */
function timeText(iso: string): string {
  return new Date(iso).toLocaleString("vi-VN", VN_TIME);
}

/** Một ô số trong khung chi tiết. */
interface Stat {
  /** Nhãn. */
  label: string;
  /** Giá trị đã định dạng. */
  value: string;
  /** Màu chữ. */
  color?: string;
}

/**
 * @param value - điểm chấm
 * @returns điểm gọn, "Chưa có" khi chưa chấm (không phải 0)
 */
function scoreText(value: number | null | undefined): string {
  return value == null ? "Chưa có" : String(Math.round(value * SCORE_DECIMALS) / SCORE_DECIMALS);
}

/**
 * @param youtubeVideoId - video trên YouTube
 * @returns lượt xem, CTR, giữ chân đã đồng bộ
 */
async function publishedStats(youtubeVideoId: string): Promise<Stat[]> {
  const [stats, insights] = await Promise.all([readStatsSnapshot(), readVideoInsightsSnapshot()]);
  const { views, ctr, ctrTone, min2, min2Tone } = metricsOf(insights[youtubeVideoId], stats.videos[youtubeVideoId]?.views);

  return [
    { label: "Lượt xem", value: views },
    { label: "CTR", value: ctr, color: TONE_COLOR[ctrTone] },
    { label: "Phút 2", value: min2, color: TONE_COLOR[min2Tone] },
  ];
}

/**
 * @param when - giờ hẹn đăng
 * @param scores - điểm QC và kịch bản
 * @returns ba ô của video chưa đăng
 */
function pendingStats(when: HubWhen, scores: ReviewScores | undefined): Stat[] {
  const color = when.isLate ? "var(--ui-bad)" : undefined;
  const qc = scoreText(scores?.qc);
  const script = scoreText(scores?.doctor);

  return [{ label: "Hẹn đăng", value: when.text, color }, { label: "Điểm QC", value: qc }, { label: "Kịch bản", value: script }];
}

/**
 * @param panel - dữ liệu khung chi tiết
 * @returns các dòng của khối Thông tin
 */
function panelFacts({ card, qcEngine, updatedAt }: VideoPanelData): [string, string][] {
  const chapter = card.compilation ? `${card.compilation.from}–${card.compilation.to}` : `${card.chapterNo} · ${card.chapterTitle}`;
  const facts: [string, string | null][] = [
    ["Truyện", card.seriesTitle],
    ["Kênh", channelName(card.channel)],
    ["Chương", chapter],
    ["Thời lượng", durationText(card.durationSec) ?? "Chưa có"],
    ["Mã video", `#${card.id}`],
    ["YouTube", card.ytPrivacy],
    ["Máy chấm QC", qcEngine && QC_ENGINE_LABELS[qcEngine]],
    [card.youtubeVideoId ? "Đăng lúc" : "Hẹn đăng", card.publishAt && timeText(card.publishAt)],
    ["Cập nhật", timeText(updatedAt)],
  ];

  return facts.filter((fact): fact is [string, string] => Boolean(fact[1]));
}

/**
 * @param props - các ô số
 * @returns hàng ba ô
 */
function Stats({ stats }: { stats: Stat[] }) {
  return <dl className="vh-stats">{stats.map(({ label, value, color }) => <div key={label}><dt>{label}</dt><dd style={{ color }}>{value}</dd></div>)}</dl>;
}

/**
 * Khung chi tiết của trang Video: xem bản xuất, vướng gì, đúng các thao tác hợp lệ với trạng thái hiện tại.
 * @param props - mã video
 * @returns khung chi tiết
 */
export async function VideoPanel({ id }: { id: number }) {
  const panel = await videoPanel(id);
  if (!panel) {
    return <p className="vh-pin">Không tìm thấy video #{id}.</p>;
  }

  const { card, life, slimRewriting, longAssetId, qcScore, qcAiUnavailable, cpuBudgetExhausted, qcIssues, uploadError, shorts } = panel;
  const video = { ...card, publishTitle: panel.publishTitle, thumbText: panel.thumbText };
  const scores = (await reviewScores([video.id])).get(video.id);
  const stage = STATUS_LABELS[video.status];
  const thumb = hubThumb(video);
  const { owner, review, canApprove, discards, canRepublish, offersFeedback, published } = await decidePanelActions(panel);
  const isInMachine = MACHINE_STATUSES.includes(video.status);
  const hold = canApprove ? describeQcHold({ score: qcScore, passScore: (await loadQcThresholds()).pass, aiUnavailable: qcAiUnavailable, cpuBudgetExhausted, issues: qcIssues }) : null;
  const tools = availableVideoTools({ hasExport: Boolean(longAssetId), status: video.status, uploadStatus: video.uploadStatus, youtubeVideoId: video.youtubeVideoId, slimRewriting, life, ...owner });
  const error = video.error || (video.uploadStatus === FAILED_UPLOAD_STATUS ? uploadError : null);
  const when = whenText(video, new Date());
  const stats = video.youtubeVideoId ? await publishedStats(video.youtubeVideoId) : pendingStats(when, scores);
  const facts = panelFacts(panel);
  const percent = Math.round((video.pct ?? 0) * PERCENT);
  const isScriptHeld = video.status === RenderStatus.Held && !longAssetId && !slimRewriting;
  const scriptNote = panel.scriptIssues?.join(" ") || error;

  return (
    <article className="vh-detail">
      {longAssetId
        ? <div className="vh-player aspect-video"><Player videoId={video.id} assetId={longAssetId} poster={thumb.src ?? undefined} /></div>
        : <div className="vh-player"><CoverImage src={thumb.src} text={thumb.text} tile={thumb.tile} className="vh-cover" /></div>}
      <div className="vh-pin space-y-4">
        <header>
          <span className="vh-tag" data-tone={stage.tone}>{stage.label}</span>
          <h2>{hubTitle(video)}</h2>
        </header>

        {slimRewriting && <RewriteHoldNotice />}

        {REVIEW_STATUSES.includes(video.status) && panel.elderOpeningWarning && (
          <p className="vh-warn"><strong>Nhận xét biên tập mở đầu</strong><span>{panel.elderOpeningWarning}</span></p>
        )}

        {review && <FootballReviewNote review={review} />}

        {isScriptHeld && (
          <section className="vh-warn">
            <h3><TriangleAlert size={ICON_SIZE} aria-hidden="true" />Chưa dựng được video</h3>
            <p>{scriptNote || "Kịch bản bị giữ lại trước khi dựng. Mở chương để sửa, rồi dựng lại."}</p>
          </section>
        )}

        <MetadataHoldNotice issues={panel.metadataIssues} />

        {hold && <QcHoldNotice hold={hold} canJump={Boolean(longAssetId)} />}

        {!isScriptHeld && showsErrorNotice(panel, error, Boolean(hold)) && error && <ErrorNotice message={error} />}

        {isInMachine && (
          <div className="vh-progress">
            <p><b data-tone="run">{percent}%</b> {video.live ?? "Đang xếp hàng chờ dựng"}</p>
            <span className="vh-meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Tiến độ dựng"><i style={{ width: `${percent}%` }} /></span>
            <p className="vh-muted">Dựng xong, video tự chuyển lên “Chờ bạn”. Máy không tự đăng.</p>
          </div>
        )}

        <Stats stats={stats} />

        <nav className="vh-links" aria-label="Mở công cụ">
          <Link href={`/videos/${video.id}`} className="vh-btn">Tiến trình</Link>
          <Link href={`/studio/pipeline/${video.id}`} className="vh-btn">Phân cảnh</Link>
          <Link href={videoEditorHref({ videoId: video.id, life })} className="vh-btn">Dựng phim</Link>
        </nav>

        {/* Key riêng từng khối: hai con anh em cùng key={video.id} làm router.refresh nhân bản cụm nút (RCA PANEL-DUP-KEY). */}
        <details key={`tools-${video.id}`} className="vh-details">
          <summary>Công cụ khác và góp ý</summary>
          <div>
            {!panel.editableChapter && <PanelTools videoId={video.id} tools={tools} />}
            {offersFeedback && <OwnerFeedback chapterId={panel.chapterId} />}
            <PanelShorts shorts={shorts} legacyShortId={video.youtubeShortId} />
          </div>
        </details>

        <WideDetails summary="Thông tin">
          <dl className="vh-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </WideDetails>

        <div key={`actions-${video.id}`} className="vh-acts">
          {panel.editableChapter && <Link href={`/chapters/${panel.chapterId}#edit-held`} className="vh-btn vh-main">Sửa chương và dựng lại</Link>}
          {isScriptHeld && !panel.editableChapter && <Link href={`/chapters/${panel.chapterId}`} className="vh-btn vh-main">Mở chương để sửa</Link>}
          {isInMachine && <Link href={`/videos/${video.id}`} className="vh-btn vh-main">Xem tiến trình</Link>}
          {video.youtubeVideoId && (
            <a href={`https://studio.youtube.com/video/${video.youtubeVideoId}/edit`} target="_blank" rel="noreferrer" className="vh-btn vh-main">
              <ExternalLink size={ICON_SIZE} aria-hidden="true" />Mở YouTube Studio
            </a>
          )}
          <PanelActions
            videoId={video.id}
            assetId={longAssetId}
            metadataIssues={panel.metadataIssues}
            canApprove={canApprove}
            canRerender={!panel.editableChapter && tools.includes(RERENDER_TOOL)}
            isRerenderMain={video.status === RenderStatus.Failed && !canApprove && !published}
            canRepublish={canRepublish}
            discards={discards}
            canRequc={tools.includes("requc")}
          />
        </div>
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

/**
 * Player bản xuất long.mp4; chưa bấm phát thì không tải.
 * @param props - video, bản xuất và ảnh bìa
 * @returns trình phát
 */
function Player({ videoId, assetId, poster }: { videoId: number; assetId: number; poster: string | undefined }) {
  return (
    <video key={assetId} data-qc-player controls preload="none" poster={poster} className="size-full" src={`/api/videos/${videoId}/long.mp4?v=${assetId}`}>
      <track kind="captions" />
    </video>
  );
}
