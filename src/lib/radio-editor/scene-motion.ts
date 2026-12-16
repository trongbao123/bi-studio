import { DEFAULT_STILL_MOTION_LABEL, EDL_CAMERA_MOVE_LABEL, STILL_SCENE_LABEL_PREFIX } from "./constants/scene-label.constant";
import type { RadioEditorSegment } from "./types";

/** Shot gốc là clip i2v của Video Artist: dựng lại từ ảnh thì mất chuyển động clip. */
export function isMotionClipScene({ originalShot }: Pick<RadioEditorSegment, "originalShot">) {
  const isHeroClip = originalShot?.emphasis.includes("hero_clip") ?? false;

  return isHeroClip;
}

/** Shot EDL dùng để dựng lại cảnh từ ảnh; clip i2v không có chuyển động ảnh để giữ. */
export function stillSceneShot(segment: Pick<RadioEditorSegment, "originalShot">) {
  if (isMotionClipScene(segment)) return undefined;

  return segment.originalShot;
}

/** Nhãn làn Máy quay cho cảnh chưa chọn máy quay riêng. */
export function stillSceneMotionLabel(segment: Pick<RadioEditorSegment, "originalShot">) {
  const shot = stillSceneShot(segment);
  const motion = shot ? EDL_CAMERA_MOVE_LABEL[shot.camera.move] : DEFAULT_STILL_MOTION_LABEL;

  return `${STILL_SCENE_LABEL_PREFIX}${motion}`;
}
