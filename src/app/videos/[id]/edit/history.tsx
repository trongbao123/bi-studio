import { SCENE_FRAMING_LABEL, SCENE_MOTION_LABEL } from "@/lib/radio-editor/constants/scene-label.constant";
import type { RadioEditEntry, RadioEditorChange } from "@/lib/radio-editor/storage-types";
import { RadioEditKind } from "@/lib/radio-editor/enums/RadioEditKind.enum";
/** Nội dung lịch sử dùng chỉ số và tên asset đã lưu trong revision. */
function editDescription(change: RadioEditorChange) {
  switch (change.kind) {
    case RadioEditKind.Camera: {
      const description = `Máy quay · ${SCENE_FRAMING_LABEL[change.framing] ?? change.framing} · ${SCENE_MOTION_LABEL[change.motion] ?? change.motion}`;

      return description;
    }
    case RadioEditKind.Clip:
      return `Chọn clip #${change.clipId}`;
    case RadioEditKind.Portrait:
      return `Chọn ảnh ${change.assetName}`;
    case RadioEditKind.Redraw:
      return "Yêu cầu vẽ lại chân dung";
    case RadioEditKind.Caption:
      return `Phụ đề · ${change.text}`;
    case RadioEditKind.Speech:
      return `Lời đọc · ${change.text}`;
  }
}

/** Các revision đã ghi tăng dần trong cơ sở dữ liệu. */
interface HistoryProps {
  /** Hiển thị bản mới nhất trước. */
  entries: RadioEditEntry[];
  /** Cho phép hoàn tác khi còn thao tác hiệu lực của đúng nguồn. */
  canUndo: boolean;
  /** Gửi yêu cầu đối chiếu revision ở máy chủ. */
  onUndo: () => void;
}

/** Ghi rõ người và thời điểm thay đổi từng đoạn. */
export function EditHistory({ entries, canUndo, onUndo }: HistoryProps) {
  return (
    <section className="ve-history">
      <header>
        <h2>Lịch sử chỉnh sửa</h2>
        <button disabled={!canUndo} onClick={onUndo}>
          Hoàn tác lần cuối
        </button>
      </header>
      {entries.length ? (
        <ol>
          {entries.map((e) => (
            <li key={e.revision}>
              <strong>Đoạn {e.segmentIndex + 1}</strong> ·{" "}
              {e.undoRevision ? `Hoàn tác bản ${e.undoRevision}` : editDescription(e.change)}{" "}
              <small>
                {e.actor} · {new Date(e.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
              </small>
            </li>
          ))}
        </ol>
      ) : (
        <p>Chưa có chỉnh sửa.</p>
      )}
    </section>
  );
}
