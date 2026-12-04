import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

type ReachSample = { channel: string; youtubeId: string; impressions: number; ctrFraction: number; firstDay: string; lastDay: string };

/** Return the dated measurement only for the publication that produced it. */
export async function readHistoricalReach(channel: string, youtubeId: string): Promise<ReachSample | null> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, `yt_reach:${channel}:${youtubeId}`));
  const sample = row?.value as ReachSample | undefined;
  if (sample?.channel !== channel || sample.youtubeId !== youtubeId || !Number.isSafeInteger(sample.impressions) || sample.impressions <= 0) return null;
  if (!Number.isFinite(sample.ctrFraction) || sample.ctrFraction < 0 || sample.ctrFraction > 1 || !sample.firstDay || !sample.lastDay) return null;
  return sample;
}
