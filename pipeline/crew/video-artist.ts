import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Edl } from "@/lib/crew/edl";
import { prepareClipImage } from "../i2v";
import { motionPrompt } from "../i2v-plan";
import { gpuQuota, kaggleAuth, runI2v } from "../kaggle";
import type { CrewFrame } from "./colorist";

type VideoArtistInput = {
  edl: Edl;
  limit: number;
  frames: CrewFrame[];
  videoId: number;
  dir: string;
};

const ESTIMATED_SECONDS_PER_CLIP = 90;
const AMBIENT_MOTION = "Subtle movement of existing fabric, foliage or light where visible, stable framing, preserve faces and composition";

/** Generate motion only for marked shots with existing stills and available GPU capacity. */
export async function runVideoArtist({ edl, limit, frames, videoId, dir }: VideoArtistInput, render = runI2v): Promise<Map<string, string>> {
  const clips = new Map<string, string>();
  if (!Number.isSafeInteger(limit) || limit <= 0 || !kaggleAuth()) return clips;
  const frameByShotId = new Map(frames.map((frame) => [frame.shotId, frame.jpg]));
  const selected = edl.shots.filter((shot) => shot.emphasis.includes("hero_clip") && frameByShotId.has(shot.shotId)).slice(0, limit);
  if (!selected.length) return clips;
  const quota = await gpuQuota().catch(() => null);
  const estimatedSeconds = selected.length * ESTIMATED_SECONDS_PER_CLIP;
  if (quota && quota.totalSeconds - quota.usedSeconds < estimatedSeconds) return clips;

  const workDir = path.join(dir, "video-artist");
  await mkdir(workDir, { recursive: true });
  const jobs: Parameters<typeof runI2v>[0]["jobs"] = [];
  for (const [id, { shotId }] of selected.entries()) {
    const file = path.join(workDir, `still-${id}.jpg`);
    const prepared = await prepareClipImage(frameByShotId.get(shotId)!, file).then(() => true, () => false);
    if (prepared) jobs.push({ id, image: path.basename(file), prompt: motionPrompt(AMBIENT_MOTION), file });
  }
  if (!jobs.length) return clips;
  const kaggleRun = await render({ videoId, dir: workDir, jobs });
  for (const [id, file] of kaggleRun.clips) {
    const shot = selected[id];
    if (shot) clips.set(shot.shotId, file);
  }
  return clips;
}
