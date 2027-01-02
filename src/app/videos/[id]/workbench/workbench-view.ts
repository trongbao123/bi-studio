import { assetUrl } from "@/lib/asset-url";
import { videoTitle } from "@/components/studio-cards";
import { channelName } from "@/lib/channel-filter";
import { chapterHref } from "@/lib/story-flow/flow";
import { describeQcHold } from "@/lib/video-review";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import type { VideoDetail } from "../load-video-detail";
import { pipelineRefreshMs, runningFraction, runningLine, stepStrip, type StripStep } from "../timeline/step-strip";
import type { PlayerSource } from "./player-source";
import { playerSourceOf } from "./video-cards";
import { describeOwnerBox, describeQcRows, type OwnerBox, type QcRow } from "../video-detail";

/** Phần của trang video mà xưởng cần, đã chuyển thành dữ liệu thuần truyền được sang client. */
export interface WorkbenchDetailView {
  /** Video. */
  videoId: number;
  /** Tên video. */
  title: string;
  /** Tên kênh. */
  channel: string;
  /** Tên chương: "Chương N · tên". */
  chapterTitle: string;
  /** Đích mở chương. */
  chapterHref: string;
  /** Số chương. */
  chapterNo: number;
  /** Giai đoạn của video. */
  phase: VideoPhase;
  /** Hộp Việc của bạn. */
  box: OwnerBox;
  /** Sáu bước dựng. */
  steps: StripStep[];
  /** Dòng tiến độ của bước đang chạy. */
  runningLine: string | null;
  /** Tỉ lệ hoàn thành 0–1 của bước đang chạy. */
  runningFraction: number | null;
  /** Chu kỳ tự làm mới trang, null khi không còn dựng. */
  refreshMs: number | null;
  /** Trình phát, null khi chưa có bản dựng. */
  player: PlayerSource | null;
  /** Bản xuất đang duyệt, null khi chưa có. */
  assetId: number | null;
  /** Id ảnh bìa đang hiện, null khi video chưa có bìa. */
  thumbnailId: number | null;
  /** Lý do dựng lỗi, null khi không lỗi. */
  failureText: string | null;
}

/** Kết quả dựng phần trang video cho xưởng. */
export interface WorkbenchViewParts {
  /** Dữ liệu truyền sang client. */
  view: WorkbenchDetailView;
  /** Các dòng QC. */
  rows: QcRow[];
  /** Lý do QC giữ video. */
  hold: ReturnType<typeof describeQcHold>;
  /** Ảnh bìa, undefined khi chưa có. */
  poster: string | undefined;
  /** Tiêu đề YouTube đã soạn hoặc tên video. */
  title: string;
}

/**
 * Đổi chi tiết video của trang cũ thành dữ liệu cho xưởng.
 *
 * @param detail - Chi tiết video do `loadVideoDetail` gom.
 * @returns Dữ liệu cho client cùng các phần ở server (QC, ảnh bìa, tiêu đề) để dựng bảng bên phải.
 */
export function describeWorkbenchView(detail: VideoDetail): WorkbenchViewParts {
  const { panel, flow, phase, qc, passScore, now } = detail;
  const { card, longAssetId } = panel;
  const issues = qc?.issues ?? [];
  const byCriterion = qc?.byCriterion ?? null;
  const score = qc?.score ?? null;
  const aiUnavailable = qc?.aiUnavailable ?? null;
  const rows = describeQcRows({ byCriterion, passScore, issues });
  const cpuBudgetExhausted = Boolean(qc?.cpuBudgetExhausted);
  const hold = describeQcHold({ score, passScore, aiUnavailable, cpuBudgetExhausted, issues });
  const ownerBox = describeOwnerBox({
    flow, phase, videoId: card.id, chapterId: panel.chapterId, hasExport: Boolean(longAssetId),
    canApprove: detail.canApprove, canRerender: detail.canRerender, canRepublish: detail.canRepublish, isLoginExpired: detail.isLoginExpired, qcRows: rows, editChapterHref: detail.editChapterHref, now, football: detail.football,
  });
  const box = { ...ownerBox, metadataIssues: panel.metadataIssues };
  const poster = card.ytThumb ?? (card.hasThumb ? assetUrl(card.id, card.thumbFile, card.thumbVersion) : undefined);
  const title = detail.title ?? videoTitle(card);
  const refreshMs = pipelineRefreshMs({ progress: detail.progress, status: card.status, updatedAt: panel.updatedAt, nowMs: now.getTime() });
  const failureText = phase === VideoPhase.Failed ? box.body : null;
  const chapterTitle = `Chương ${card.chapterNo} · ${card.chapterTitle}`;
  const view: WorkbenchDetailView = {
    videoId: card.id, title: videoTitle(card), channel: channelName(card.channel), chapterTitle, chapterHref: chapterHref(panel.chapterId), chapterNo: card.chapterNo, phase, box,
    steps: stepStrip(detail.progress, card.status), runningLine: runningLine(detail.progress), runningFraction: runningFraction(detail.progress), refreshMs,
    player: playerSourceOf(detail, poster), assetId: longAssetId, thumbnailId: panel.thumbnailId, failureText,
  };

  return { view, rows, hold, poster, title };
}
