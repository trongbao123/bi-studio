import { assetUrl } from "@/lib/asset-url";
import { describeQcHold } from "@/lib/video-review";
import { videoTitle } from "@/components/studio-cards";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { QcVerdict } from "./enums/QcVerdict.enum";
import { OwnerBoxView } from "./owner-box";
import { QcPlayer } from "./qc-player";
import type { VideoDetail } from "./load-video-detail";
import { describeOwnerBox, describeQcRows, describeStageStrip, qcMarkers, type QcRow } from "./video-detail";
import { VideoHeader } from "./video-header";
import { StageStrip, VideoTabs } from "./video-tabs";

/** Ô thông tin khi chưa có gì để hiện. */
const EMPTY_BOX_CLASS = "rounded-2xl border border-dashed border-[var(--border-strong,rgba(148,163,255,.24))] bg-[var(--panel,#12141f)] p-6";

/** Thẻ nền đặc chứa một nhóm thông tin. */
const CARD_CLASS = "rounded-2xl border border-[var(--border-strong,rgba(148,163,255,.24))] bg-[var(--panel,#12141f)] p-5";

/** Nhãn Đạt / Chưa đạt. */
const VERDICT_TAG: Record<QcVerdict, { text: string; className: string } | null> = {
  [QcVerdict.Pass]: { text: "Đạt", className: "bg-[var(--ok-bg,rgba(79,179,154,.16))] text-[#4fb39a]" },
  [QcVerdict.Fail]: { text: "Chưa đạt", className: "bg-[var(--warn-bg,rgba(212,168,75,.16))] text-[#d4a84b]" },
  [QcVerdict.Unrated]: null,
};

/** Màu thanh điểm theo kết luận. */
const BAR_COLOR: Record<QcVerdict, string> = {
  [QcVerdict.Pass]: "bg-[#4fb39a]",
  [QcVerdict.Fail]: "bg-[#d4a84b]",
  [QcVerdict.Unrated]: "bg-[#a9a8bd]",
};

/** Thang điểm tối đa để vẽ thanh. */
const BAR_SCALE = 100;

/**
 * Một dòng tiêu chí: tên, Đạt/Chưa đạt, thanh điểm có vạch ngưỡng, điểm và lời giải thích.
 * @param props - dòng QC
 * @returns dòng
 */
function QcRowView({ row }: { row: QcRow }) {
  const tag = VERDICT_TAG[row.verdict];
  const scoreLine = row.thresholdText ? `${row.scoreText} / ${row.thresholdText}` : row.scoreText;

  return (
    <li className="space-y-2 border-t border-white/10 py-4 first:border-t-0">
      <div className="flex items-center justify-between gap-3">
        <b className="font-semibold">{row.label}</b>
        {tag && <span className={`rounded-md px-2 py-0.5 text-sm font-semibold ${tag.className}`}>{tag.text}</span>}
      </div>
      <div className="flex items-center gap-3">
        <div className="relative h-2 flex-1 rounded bg-white/10" aria-hidden="true">
          <div className={`h-full rounded ${BAR_COLOR[row.verdict]}`} style={{ width: `${Math.min(row.score, BAR_SCALE)}%` }} />
          {row.threshold !== null && <div className="absolute -top-1 h-4 w-0.5 bg-white" style={{ left: `${Math.min(row.threshold, BAR_SCALE)}%` }} />}
        </div>
        <span className="shrink-0 text-right text-base tabular-nums">{scoreLine}</span>
      </div>
      {row.why && <p className="text-sm text-[#a9a8bd]">{row.why}</p>}
    </li>
  );
}

/**
 * Thẻ "Máy QC nhận xét".
 * @param props - các dòng QC, lời nhắc khi AI chưa chấm, lý do chưa có điểm
 * @returns thẻ
 */
function QcCard({ rows, aiNote, emptyText }: { rows: QcRow[]; aiNote: string | null; emptyText: string }) {
  return (
    <section aria-label="Máy QC nhận xét" className={CARD_CLASS}>
      <h2 className="text-base font-bold">Máy QC nhận xét</h2>
      {rows.length === 0 && <p className="mt-3 text-base text-[#a9a8bd]">{emptyText}</p>}
      {aiNote && <p className="mt-3 text-sm text-[#d4a84b]">{aiNote}.</p>}
      {rows.length > 0 && <ul className="mt-2">{rows.map((row) => <QcRowView key={row.criterion} row={row} />)}</ul>}
    </section>
  );
}

/**
 * Chỗ xem video: player khi đã có bản xuất, ô chữ khi chưa.
 * @param props - dữ liệu video, ảnh bìa, câu giải thích khi chưa có video
 * @returns player hoặc ô chữ
 */
function VideoStage({ detail, poster, emptyMessage }: { detail: VideoDetail; poster: string | undefined; emptyMessage: string }) {
  const { panel, qc } = detail;
  const { card, longAssetId } = panel;
  if (!longAssetId) {
    return (
      <div className={`${EMPTY_BOX_CLASS} grid min-h-[320px] place-items-center text-center`}>
        <div className="space-y-2">
          <p className="text-[26px] font-bold">Chưa có video để xem</p>
          <p className="text-base text-[#a9a8bd]">{emptyMessage}</p>
        </div>
      </div>
    );
  }

  const issues = qc?.issues ?? [];
  const markers = qcMarkers({ issues, durationSec: card.durationSec });

  return <QcPlayer src={`/api/videos/${card.id}/long.mp4?v=${longAssetId}`} poster={poster} markers={markers} />;
}

/**
 * Thẻ tiêu đề YouTube và ảnh bìa.
 * @param props - tiêu đề, ảnh bìa
 * @returns thẻ
 */
function TitleCard({ title, poster }: { title: string; poster: string | undefined }) {
  return (
    <section aria-label="Tiêu đề và ảnh bìa" className={`${CARD_CLASS} space-y-4`}>
      <h2 className="text-base font-bold">Tiêu đề và ảnh bìa</h2>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,260px)_1fr]">
        {poster
          // eslint-disable-next-line @next/next/no-img-element -- ảnh bìa từ kho tệp hoặc YouTube
          ? <img src={poster} alt="Ảnh bìa" className="aspect-video w-full rounded-lg object-cover" />
          : <div className="grid aspect-video place-items-center rounded-lg border border-dashed border-[var(--border-strong,rgba(148,163,255,.24))] text-sm text-[#a9a8bd]">Chưa có ảnh bìa</div>}
        <div className="space-y-1">
          <p className="text-sm text-[#a9a8bd]">Tiêu đề trên YouTube</p>
          <p className="text-base font-semibold leading-snug">{title}</p>
        </div>
      </div>
    </section>
  );
}

/**
 * Lý do chưa có nhận xét QC khi không có dòng nào.
 * @param hasExport - đã có bản dựng
 * @returns câu giải thích
 */
function qcEmptyText(hasExport: boolean): string {
  return hasExport ? "Máy QC chưa chấm video này." : "Chưa kiểm tra vì video chưa dựng xong.";
}

/**
 * Tab Tổng quan của một video.
 * @param props - dữ liệu đã gom
 * @returns trang
 */
export function VideoOverview({ detail }: { detail: VideoDetail }) {
  const { panel, flow, qc, passScore, now } = detail;
  const { card, longAssetId } = panel;
  const byCriterion = qc?.byCriterion ?? null;
  const issues = qc?.issues ?? [];
  const rows = describeQcRows({ byCriterion, passScore, issues });
  const holdInput = { score: qc?.score ?? null, passScore, aiUnavailable: qc?.aiUnavailable ?? null, cpuBudgetExhausted: Boolean(qc?.cpuBudgetExhausted), issues };
  const hold = describeQcHold(holdInput);
  const box = describeOwnerBox({
    flow, phase: detail.phase, videoId: card.id, chapterId: panel.chapterId, hasExport: Boolean(longAssetId),
    canApprove: detail.canApprove, canRerender: detail.canRerender, canRepublish: detail.canRepublish, isLoginExpired: detail.isLoginExpired, qcRows: rows, editChapterHref: detail.editChapterHref, now,
  });
  const poster = card.ytThumb ?? (card.hasThumb ? assetUrl(card.id, card.thumbFile, card.thumbVersion) : undefined);
  const title = detail.title ?? videoTitle(card);

  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-6 px-4 py-6 lg:px-8">
      <VideoHeader card={card} now={now} />
      <StageStrip steps={describeStageStrip(flow)} isBlocked={flow.state === StageState.Blocked} />
      <VideoTabs videoId={card.id} active="overview" />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(360px,460px)]">
        <div className="space-y-6">
          <VideoStage detail={detail} poster={poster} emptyMessage={box.body} />
          <TitleCard title={title} poster={poster} />
        </div>
        <div className="space-y-6">
          <OwnerBoxView box={box} videoId={card.id} assetId={longAssetId} />
          <QcCard rows={rows} aiNote={detail.phase === VideoPhase.Published ? null : hold.aiNote} emptyText={qcEmptyText(Boolean(longAssetId))} />
        </div>
      </div>
    </div>
  );
}
