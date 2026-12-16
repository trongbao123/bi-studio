import { SCENE_FRAMING_LABEL, SCENE_MOTION_LABEL } from "@/lib/radio-editor/constants/scene-label.constant";
import { RadioEditKind } from "@/lib/radio-editor/enums/RadioEditKind.enum";
import { SceneFraming, SceneMotion } from "@/lib/radio-editor/enums/SceneCamera.enum";
import type { RadioEditorSegment } from "@/lib/radio-editor/types";
import type { RadioEditorChange } from "@/lib/radio-editor/storage-types";

/** Máy quay dùng ảnh của cảnh và thời lượng đã cố định trong EDL. */
interface CameraProps {
  /** Cảnh đang chọn trên timeline. */
  segment: RadioEditorSegment;
  /** Bản xuất bị khoá hoặc thao tác trước đang lưu. */
  busy: boolean;
  /** Ghi lựa chọn vào lịch sử nháp. */
  onSave: (change: RadioEditorChange) => void;
}

/** Khung hình gốc được giữ cho đến khi người biên tập chọn cỡ hoặc chuyển động. */
export function SceneCamera({ segment, busy, onSave }: CameraProps) {
  const framing = segment.camera?.framing ?? SceneFraming.Full;
  const motion = segment.camera?.motion ?? SceneMotion.Still;

  return (
    <fieldset className="ve-camera" disabled={busy || !segment.portraitFile}>
      <legend>Cỡ cảnh</legend>
      <div className="ve-camera-options">
        {Object.values(SceneFraming).map(size => (
          <button key={size} aria-pressed={segment.camera?.framing === size}
            onClick={() => onSave({ kind: RadioEditKind.Camera, framing: size, motion })}>{SCENE_FRAMING_LABEL[size]}</button>
        ))}
      </div>
      <h3>Chuyển động cả cảnh</h3>
      <div className="ve-camera-options">
        {Object.values(SceneMotion).map(move => (
          <button key={move} aria-pressed={segment.camera?.motion === move}
            onClick={() => onSave({ kind: RadioEditKind.Camera, framing, motion: move })}>{SCENE_MOTION_LABEL[move]}</button>
        ))}
        <button disabled title="Vòng quanh cần nguồn hình 3D">Vòng quanh</button>
      </div>
      <p className="ve-hint">Vòng quanh cần nguồn hình 3D.</p>
      {!segment.portraitFile && <p>Thiếu ảnh cảnh để dựng chuyển động.</p>}
    </fieldset>
  );
}
