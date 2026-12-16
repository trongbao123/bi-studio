import type { RadioEditorModel } from "@/lib/radio-editor/types";
import Link from "next/link";
import { ArrowLeft, Clapperboard, History, Sparkles, Upload } from "lucide-react";

/** Lệnh cấp video luôn thao tác trên revision đang xem. */
interface ToolbarProps {
  /** Metadata và chứng cứ soát của bản đang xem. */
  model: RadioEditorModel;
  /** Trạng thái mở của bảng lịch sử. */
  historyOpen: boolean;
  /** Câu hợp lệ và runner có thể nhận yêu cầu. */
  canSuggest: boolean;
  /** Đã có thay đổi trên bản có nguồn xác nhận. */
  canExport: boolean;
  /** Đóng hoặc mở nhật ký. */
  onHistory: () => void;
  /** Xin đề nghị viết lại câu. */
  onSuggest: () => void;
  /** Xếp job trên runner. */
  onExport: () => void;
}

/** Các lệnh chính của xưởng và đường quay về trang video. */
export function RadioToolbar({
  model,
  historyOpen,
  canSuggest,
  canExport,
  onHistory,
  onSuggest,
  onExport,
}: ToolbarProps) {
  const reviewed = model.currentAssetId !== null && model.reviewedAssetId === model.currentAssetId && !model.hasExportChanges;

  return (
    <header className="ve-header">
      <Link href={`/videos/${model.videoId}`} className="ve-back" aria-label="Về trang video">
        <ArrowLeft size={18} />
      </Link>
      <div className="ve-title">
        <span>
          <Clapperboard size={14} /> Xưởng phim <b>/</b> {model.lifeScenes ? "Chuyện đời" : "RADIO"} <small className="ve-review">{reviewed ? "Đã soát" : "Chưa soát"}</small>
        </span>
        <h1>{model.title}</h1>
      </div>
      <div className="ve-actions">
        <button aria-expanded={historyOpen} onClick={onHistory}>
          <History size={16} /> Lịch sử
        </button>
        <button disabled={!canSuggest} onClick={onSuggest}>
          <Sparkles size={15} /> Nhờ AI sửa
        </button>
        <button className="ve-export" disabled={!canExport} onClick={onExport}>
          <Upload size={15} /> Xuất video
        </button>
      </div>
    </header>
  );
}
