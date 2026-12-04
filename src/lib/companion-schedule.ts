import type { VideoMeta } from "@/db/schema";
import { SHORT_DELAY_HOURS } from "./short-backfill";

const HOUR_MS = 3_600_000;
const CLIP_INTERVAL_HOURS = 24;

/** Highlight zero follows the legacy Short slot; later highlights have their own days. */
export function companionPublishAt(parentAt: Date | null, index: number, now: Date): Date {
  const base = Math.max(now.getTime(), parentAt?.getTime() ?? 0);
  return new Date(base + (SHORT_DELAY_HOURS + CLIP_INTERVAL_HOURS * index) * HOUR_MS);
}

/** Return every known upload once, preserving slot indices even when QC withheld an earlier clip. */
export function companionUploads(meta: VideoMeta | null, legacyId: string | null): { id: string; index: number }[] {
  const clips = meta?.companionShort?.clips ?? [];
  const uploads = clips.flatMap((clip, index) => clip.youtubeId ? [{ id: clip.youtubeId, index }] : []);
  if (legacyId && !uploads.some(({ id }) => id === legacyId)) uploads.unshift({ id: legacyId, index: 0 });
  return uploads;
}
