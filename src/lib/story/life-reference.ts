import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

export const LIFE_REFERENCE_KEY = "life_reference_v1";
export const LIFE_REFERENCE_LESSON_MAX = 1500;
export const LIFE_REFERENCE_DEFAULT_COUNT = 15;
const MIN_STORY_SECONDS = 1800;
const ANALYSIS_LABEL_MAX_CHARS = 300;
const MAX_ESCALATION_EVENTS = 50;
const MAX_PERCENT = 100;
const SECONDS_PER_MINUTE = 60;
const SOURCE_COPY_WORD_COUNT = 8;

export const lifeReferenceAnalysisSchema = z.object({
  hookType: z.string().max(ANALYSIS_LABEL_MAX_CHARS).describe("Loại móc câu trong 30 giây đầu; ghi không rõ nếu thiếu đoạn này"),
  mainConflictMinute: z.number().nonnegative().nullable(),
  escalationMinutes: z.array(z.number().nonnegative()).max(MAX_ESCALATION_EVENTS),
  dialoguePercent: z.number().min(0).max(MAX_PERCENT),
  climaxMechanism: z.string().max(ANALYSIS_LABEL_MAX_CHARS),
  endingStyle: z.string().max(ANALYSIS_LABEL_MAX_CHARS),
  themeGroup: z.string().max(ANALYSIS_LABEL_MAX_CHARS),
  retentionDevice: z.string().max(ANALYSIS_LABEL_MAX_CHARS),
}).refine((analysis) => [analysis.hookType, analysis.climaxMechanism, analysis.endingStyle, analysis.themeGroup, analysis.retentionDevice].join("").length <= ANALYSIS_LABEL_MAX_CHARS, "Nhãn phân tích tổng cộng không quá 300 ký tự.");
export const lifeReferenceVideoSchema = z.object({
  id: z.string().regex(/^[\w-]{11}$/), title: z.string(), channel: z.string(), channelId: z.string(),
  views: z.number().nonnegative(), durationSeconds: z.number().positive(),
  analysis: lifeReferenceAnalysisSchema,
});
export const lifeReferenceSchema = z.object({
  scannedAt: z.string().datetime(), lesson: z.string().max(LIFE_REFERENCE_LESSON_MAX),
  videos: z.array(lifeReferenceVideoSchema),
});
export type LifeReference = z.infer<typeof lifeReferenceSchema>;
export type LifeReferenceAnalysis = z.infer<typeof lifeReferenceAnalysisSchema>;
export type LifeReferenceVideo = z.infer<typeof lifeReferenceVideoSchema>;
export type LifeReferenceCandidate = Omit<LifeReferenceVideo, "analysis"> & { language: string };
export type TimedReferenceCue = { startSeconds: number; endSeconds: number; text: string };

/** Parses the optional number of top search results before subtitle availability is checked. */
export function parseLifeReferenceArg(arg: string): number {
  if (arg === "lifereference") return LIFE_REFERENCE_DEFAULT_COUNT;
  const match = /^lifereference:([1-9]\d*)$/.exec(arg);
  const count = Number(match?.[1]);
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Cần lifereference[:số nguyên dương].");
  return count;
}

type SelectLifeReferenceInput = { candidates: readonly LifeReferenceCandidate[]; ownChannelIds: readonly string[]; count: number };
/** Search metadata must identify a Vietnamese long story before it can become a reference. */
export function selectLifeReferenceVideos({ candidates, ownChannelIds, count }: SelectLifeReferenceInput): LifeReferenceCandidate[] {
  const ownChannels = new Set(ownChannelIds);
  const unique = new Map<string, LifeReferenceCandidate>();
  for (const video of candidates) {
    if (ownChannels.has(video.channelId) || video.durationSeconds <= MIN_STORY_SECONDS) continue;
    if ((video.language !== "unknown" && !/^vi(?:-|$)/i.test(video.language)) || !Number.isFinite(video.views) || video.views < 0) continue;
    if (!/(chuyện|truyện|mẹ chồng|con bất hiếu|chồng phụ bạc)/iu.test(video.title)) continue;
    if (/(truyện ma|kinh dị|tâm linh|tu tiên|tiên hiệp|huyền huyễn|kiếm hiệp|trinh thám|ngôn tình|xuyên không)/iu.test(video.title)) continue;
    if (!unique.has(video.id)) unique.set(video.id, video);
  }
  return [...unique.values()].sort((a, b) => b.views - a.views || a.id.localeCompare(b.id)).slice(0, count);
}

function vttSeconds(timestamp: string): number {
  return timestamp.split(":").reduce((seconds, component) => seconds * SECONDS_PER_MINUTE + Number(component), 0);
}

/** Automatic captions repeat the preceding line; retain only newly spoken text with its original cue time. */
export function parseTimedVtt(vtt: string): TimedReferenceCue[] {
  const cues: TimedReferenceCue[] = [];
  let previousText = "";
  for (const block of vtt.replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = block.split("\n");
    const timingIndex = lines.findIndex((line) => /^(?:\d{2}:)?\d{2}:\d{2}\.\d{3} --> /.test(line));
    if (timingIndex < 0) continue;
    const timing = lines[timingIndex].match(/^((?:\d{2}:)?\d{2}:\d{2}\.\d{3}) --> ((?:\d{2}:)?\d{2}:\d{2}\.\d{3})/);
    if (!timing) continue;
    const startSeconds = vttSeconds(timing[1]);
    const endSeconds = vttSeconds(timing[2]);
    if (endSeconds <= startSeconds) continue;
    const fullText = lines.slice(timingIndex + 1).join(" ").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    const words = fullText.split(" ");
    const previousWords = previousText.split(" ");
    let overlap = Math.min(words.length, previousWords.length);
    while (overlap > 0 && previousWords.slice(-overlap).join(" ") !== words.slice(0, overlap).join(" ")) overlap--;
    const text = words.slice(overlap).join(" ");
    previousText = fullText;
    if (text) cues.push({ startSeconds, endSeconds, text });
  }
  return cues;
}

/** Return the validated shared reference, or null when absent, invalid or unavailable. */
export async function getLifeReference(): Promise<LifeReference | null> {
  if (!process.env.DATABASE_URL && !process.env.DB_URL) return null;
  try {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, LIFE_REFERENCE_KEY));
    const parsed = lifeReferenceSchema.safeParse(row?.value);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

type ReferenceCopyCheckInput = { derived: string; cues: readonly TimedReferenceCue[] };
/** Reject copying any eight consecutive source words into a derived record. */
export function copiesReferenceTranscript(copyCheck: ReferenceCopyCheckInput): boolean {
  const normalizeWords = (text: string) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const source = ` ${normalizeWords(copyCheck.cues.map((cue) => cue.text).join(" ")).join(" ")} `;
  const words = normalizeWords(copyCheck.derived);
  for (let index = 0; index + SOURCE_COPY_WORD_COUNT <= words.length; index++) {
    if (source.includes(` ${words.slice(index, index + SOURCE_COPY_WORD_COUNT).join(" ")} `)) return true;
  }
  return false;
}
