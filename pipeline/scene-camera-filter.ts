import { SceneFraming, SceneMotion } from "@/lib/radio-editor/enums/SceneCamera.enum";
import type { RadioEditorSegment } from "@/lib/radio-editor/types";
import { STILL_FPS } from "./still";

/** Tính chuyển động theo số khung của chính cảnh đang dựng. */
export function sceneCameraFilter(camera: RadioEditorSegment["camera"], seconds: number) {
  const base = "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1";
  if (!camera) return `fps=${STILL_FPS},${base}`;

  const framing = { [SceneFraming.Full]: 1, [SceneFraming.Medium]: 1.35, [SceneFraming.Close]: 1.75 }[camera.framing];
  const progress = `min(1,on/${Math.max(1, Math.round(seconds * STILL_FPS) - 1)})`;
  const zoom = { [SceneMotion.Still]: framing, [SceneMotion.Push]: `${framing}+0.15*${progress}`,
    [SceneMotion.Pull]: `${framing}+0.15*(1-${progress})`, [SceneMotion.Rise]: framing + 0.12, [SceneMotion.Lower]: framing + 0.12 }[camera.motion];
  const vertical = { [SceneMotion.Rise]: `(1-${progress})`, [SceneMotion.Lower]: progress }[camera.motion as SceneMotion.Rise | SceneMotion.Lower] ?? "0.5";

  return `${base},zoompan=z='${zoom}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)*${vertical}':d=1:s=1920x1080:fps=${STILL_FPS}`;
}
