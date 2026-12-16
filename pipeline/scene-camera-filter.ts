import { SceneFraming, SceneMotion } from "@/lib/radio-editor/enums/SceneCamera.enum";
import type { RadioEditorSegment } from "@/lib/radio-editor/types";
import { STILL_FPS } from "./still";

/** Tỉ lệ cắt so với khung phủ kín 16:9, giữ chủ thể ở giữa ảnh. */
const FRAME_ZOOM = { [SceneFraming.Full]: 1, [SceneFraming.Medium]: 1.35, [SceneFraming.Close]: 1.75 };
/** Khoảng zoom từ mốc đầu đến cuối cảnh. */
const ZOOM_TRAVEL = 0.15;
/** Chừa biên ảnh cho động tác lia dọc ở cỡ toàn thân. */
const TILT_MARGIN = 0.12;

/** Nội suy máy quay theo đồng hồ 24 fps dùng khi runner ghép các đoạn. */
export function sceneCameraFilter(camera: RadioEditorSegment["camera"], seconds: number) {
  const base = "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1";
  if (!camera) return `fps=${STILL_FPS},${base}`;

  const framing = FRAME_ZOOM[camera.framing];
  const lastFrame = Math.max(1, Math.round(seconds * STILL_FPS) - 1);
  const progress = `min(1,on/${lastFrame})`;
  const positions = {
    [SceneMotion.Still]: { zoom: framing, y: "0.5" },
    [SceneMotion.Push]: { zoom: `${framing}+${ZOOM_TRAVEL}*${progress}`, y: "0.5" },
    [SceneMotion.Pull]: { zoom: `${framing}+${ZOOM_TRAVEL}*(1-${progress})`, y: "0.5" },
    [SceneMotion.Rise]: { zoom: framing + TILT_MARGIN, y: `(1-${progress})` },
    [SceneMotion.Lower]: { zoom: framing + TILT_MARGIN, y: progress },
  };
  const { zoom, y } = positions[camera.motion];
  const filter = `${base},zoompan=z='${zoom}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)*${y}':d=1:s=1920x1080:fps=${STILL_FPS}`;

  return filter;
}
