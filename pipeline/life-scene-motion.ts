import path from "node:path";
import { rm } from "node:fs/promises";
import { EDL_VERSION, type Edl } from "@/lib/crew/edl";
import { stillSceneShot } from "@/lib/radio-editor/scene-motion";
import type { RadioEditorSegment } from "@/lib/radio-editor/types";
import { crossfadeGroup, LIFE_FRAMES, LIFE_SHOT_SECONDS, NORMAL, shot, xfadeNameOf } from "./render";
import { planLongShots, type PlannedShot } from "./render-timeline";

/** Chiều rộng khung đầu ra của đoạn dựng lại, khớp bản dài Chuyện đời. */
const SCENE_WIDTH = 1920;
/** Chiều cao khung đầu ra. */
const SCENE_HEIGHT = 1080;

/** Dữ liệu để dựng một cảnh Chuyện đời từ ảnh với máy quay của bản gốc. */
interface LifeSceneMotionRequest {
  /** Thư mục tạm của lượt dựng. */
  dir: string;
  /** Ảnh cảnh đã tải về. */
  image: string;
  /** Cảnh cần dựng lại. */
  segment: RadioEditorSegment;
  /** Thời lượng cảnh trên bản dài. */
  seconds: number;
  /** Đường dẫn file đầu ra. */
  out: string;
}

/** Kế hoạch shot đúng như render gốc: chỉ shot đầu của ảnh theo EDL, các shot sau xoay vòng mặc định. */
export function planLifeSceneShots(segment: RadioEditorSegment, seconds: number): PlannedShot[] {
  const before = Array.from({ length: segment.index }, () => ({ start: 0, end: 0 }));
  const scenes = [...before, { start: 0, end: seconds }];
  const actions = scenes.map(() => false);
  const edlShot = stillSceneShot(segment);
  const coldOpen = { shotIds: [], seconds: 0 };
  const edl: Edl | undefined = edlShot && { version: EDL_VERSION, shots: [edlShot], music: [], sfx: [], coldOpen, notes: "" };
  const planned = planLongShots({ scenes, actions, shotSeconds: LIFE_SHOT_SECONDS, frames: LIFE_FRAMES, edl });

  return planned.filter(planned => planned.image === segment.index);
}

/** Dựng cảnh từ ảnh bằng đúng hàm shot/crossfade của render gốc. */
export async function renderLifeSceneMotion({ dir, image, segment, seconds, out }: LifeSceneMotionRequest) {
  const shots = planLifeSceneShots(segment, seconds);
  const clips = [];
  for (const [position, planned] of shots.entries()) {
    const next = shots[position + 1];
    const clipSeconds = planned.seconds + (next ? next.fade : 0);
    const file = path.join(dir, `scene-${segment.index}-shot-${position}.mp4`);
    await shot(image, file, clipSeconds, SCENE_WIDTH, SCENE_HEIGHT, planned.motion, NORMAL, undefined, planned.frame, planned.zoom, planned.grade);
    clips.push({ file, seconds: clipSeconds, fade: planned.fade, fx: xfadeNameOf(planned.fx) });
  }
  await crossfadeGroup(clips, out);
  const removals = clips.map(clip => rm(clip.file, { force: true }));
  await Promise.all(removals);
}
