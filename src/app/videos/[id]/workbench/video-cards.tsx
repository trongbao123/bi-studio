import { PosterImage } from "../poster-image";
import { QcVerdict } from "../enums/QcVerdict.enum";
import type { VideoDetail } from "../load-video-detail";
import { qcMarkers, type QcRow } from "../video-detail";
import type { PlayerSource } from "./player-source";

/** Thẻ nền đặc chứa một nhóm thông tin. */
const CARD_CLASS = "rounded-2xl border border-border-strong bg-panel p-5";

/** Nhãn Đạt / Chưa đạt. */
const VERDICT_TAG: Record<QcVerdict, { text: string; className: string } | null> = {
  [QcVerdict.Pass]: { text: "Đạt", className: "bg-ok-bg text-jade" },
  [QcVerdict.Fail]: { text: "Chưa đạt", className: "bg-warn-bg text-gold" },
  [QcVerdict.Unrated]: null,
};

/** Màu thanh điểm theo kết luận. */
const BAR_COLOR: Record<QcVerdict, string> = {
  [QcVerdict.Pass]: "bg-jade",
  [QcVerdict.Fail]: "bg-gold",
  [QcVerdict.Unrated]: "bg-muted",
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
      {row.why && <p className="text-sm text-muted">{row.why}</p>}
    </li>
  );
}

/**
 * Thẻ "Máy QC nhận xét".
 * @param props - các dòng QC, lời nhắc khi AI chưa chấm, lý do chưa có điểm
 * @returns thẻ
 */
export function QcCard({ rows, aiNote, emptyText }: { rows: QcRow[]; aiNote: string | null; emptyText: string }) {
  return (
    <section aria-label="Máy QC nhận xét" className={CARD_CLASS}>
      <h2 className="text-base font-bold">Máy QC nhận xét</h2>
      {rows.length === 0 && <p className="mt-3 text-base text-muted">{emptyText}</p>}
      {aiNote && <p className="mt-3 text-sm text-gold">{aiNote}.</p>}
      {rows.length > 0 && <ul className="mt-2">{rows.map((row) => <QcRowView key={row.criterion} row={row} />)}</ul>}
    </section>
  );
}

/**
 * Nguồn trình phát khi đã có bản xuất.
 * @param detail - dữ liệu video
 * @param poster - ảnh bìa
 * @returns nguồn phát, null khi chưa có bản xuất
 */
export function playerSourceOf(detail: VideoDetail, poster: string | undefined): PlayerSource | null {
  const { card, longAssetId } = detail.panel;
  if (!longAssetId) {
    return null;
  }

  const issues = detail.qc?.issues ?? [];
  const markers = qcMarkers({ issues, durationSec: card.durationSec });

  return { src: `/api/videos/${card.id}/long.mp4?v=${longAssetId}`, poster, markers };
}

/**
 * Thẻ tiêu đề YouTube và ảnh bìa.
 * @param props - tiêu đề, ảnh bìa
 * @returns thẻ
 */
export function TitleCard({ title, poster }: { title: string; poster: string | undefined }) {
  return (
    <section aria-label="Tiêu đề và ảnh bìa" className={`${CARD_CLASS} space-y-4`}>
      <h2 className="text-base font-bold">Tiêu đề và ảnh bìa</h2>
      <div className="grid gap-4">
        <PosterImage src={poster} />
        <div className="space-y-1">
          <p className="text-sm text-muted">Tiêu đề trên YouTube</p>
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
export function qcEmptyText(hasExport: boolean): string {
  return hasExport ? "Chưa có nhận xét QC cho bản này." : "Chưa kiểm tra vì video chưa dựng xong.";
}
