import { buildLifeReferenceLesson, LIFE_REFERENCE_MIN_SAMPLE } from "./life-reference-lesson";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { LIFE_CLIMAX_MECHANISMS, LIFE_CONTENT_GROUPS } from "./life-direction";

export const LIFE_REFERENCE_KEY = "life_reference_v1";
export const LIFE_REFERENCE_LESSON_MAX = 1500;
export const LIFE_REFERENCE_DEFAULT_COUNT = 30;
export { LIFE_REFERENCE_MIN_SAMPLE } from "./life-reference-lesson";
const MIN_STORY_MINUTES = 20;
const MAX_STORY_MINUTES = 150;
export const LIFE_REFERENCE_CHANNEL_LIMIT = 2;
const EXCLUDED_SOURCE = /phim|vtv|htv|tập\s|full\s+hd|trailer|review/iu;
const ANALYSIS_LABEL_MAX_CHARS = 300;
const MAX_ESCALATION_EVENTS = 50;
const MAX_PERCENT = 100;
const SECONDS_PER_MINUTE = 60;
const SOURCE_COPY_WORD_COUNT = 8;

const legacyAnalysisSchema = z.object({
  hookType: z.string().max(ANALYSIS_LABEL_MAX_CHARS).describe("Loại móc câu trong 30 giây đầu; ghi không rõ nếu thiếu đoạn này"),
  mainConflictMinute: z.number().nonnegative().nullable(),
  escalationMinutes: z.array(z.number().nonnegative()).max(MAX_ESCALATION_EVENTS),
  dialoguePercent: z.number().min(0).max(MAX_PERCENT),
  climaxMechanism: z.string().max(ANALYSIS_LABEL_MAX_CHARS),
  endingStyle: z.string().max(ANALYSIS_LABEL_MAX_CHARS),
  themeGroup: z.string().max(ANALYSIS_LABEL_MAX_CHARS),
  retentionDevice: z.string().max(ANALYSIS_LABEL_MAX_CHARS),
}).refine((analysis) => [analysis.hookType, analysis.climaxMechanism, analysis.endingStyle, analysis.themeGroup, analysis.retentionDevice].join("").length <= ANALYSIS_LABEL_MAX_CHARS, "Nhãn phân tích tổng cộng không quá 300 ký tự.");
export const lifeReferenceAnalysisSchema = z.object({
  hookType: z.enum(["Mở giữa xung đột", "Câu nói gây sốc", "Kết quả trước nguyên nhân", "Câu hỏi cho người nghe", "Cảnh đời thường bình yên trước biến cố", "Tự giới thiệu hoàn cảnh và hứa kể chuyện", "Câu thoại đối đầu", "Tóm tắt bất công sắp kể", "Khác"]).describe("Chọn theo cách mở: cảnh cuối rồi quay lại thuộc Kết quả trước nguyên nhân; lời thoại gay gắt trực tiếp giữa các nhân vật thuộc Câu thoại đối đầu."),
  hookNote: z.string().trim().min(1).max(120).describe("Mô tả ngắn móc thực tế trong 30 giây đầu bằng lời riêng, kể cả khi chọn Khác; ghi chưa rõ nếu thiếu bằng chứng."),
  climaxMechanism: z.enum([...LIFE_CLIMAX_MECHANISMS.map(option => option.label), "Khác"] as const),
  endingStyle: z.enum(["Công lý/quả báo", "Lấy lại phẩm giá", "Hoà giải", "Kết mở", "Bi kịch", "Khác"]),
  narrativeVoice: z.enum(["Ngôi thứ nhất", "Ngôi thứ hai", "Ngôi thứ ba", "Đổi ngôi", "Khác"]),
  themeGroup: z.enum(LIFE_CONTENT_GROUPS.map(option => option.label)),
  mainConflictMinute: legacyAnalysisSchema.shape.mainConflictMinute,
  escalationMinutes: legacyAnalysisSchema.shape.escalationMinutes,
  dialoguePercent: legacyAnalysisSchema.shape.dialoguePercent,
});

export const lifeReferenceVideoSchema = z.object({
  id: z.string().regex(/^[\w-]{11}$/), title: z.string(), channel: z.string(), channelId: z.string(),
  views: z.number().nonnegative(), durationSeconds: z.number().positive(),
  analysis: lifeReferenceAnalysisSchema,
});
export const lifeReferenceSchema = z.object({
  version: z.literal(2), scannedAt: z.string().datetime(), lesson: z.string().max(LIFE_REFERENCE_LESSON_MAX),
  videos: z.array(lifeReferenceVideoSchema).min(LIFE_REFERENCE_MIN_SAMPLE),
});
const legacyReferenceSchema = lifeReferenceSchema.extend({
  version: z.undefined().optional(),
  videos: z.array(lifeReferenceVideoSchema.extend({ analysis: legacyAnalysisSchema })),
});
const storedAnalysisSchema = lifeReferenceAnalysisSchema.partial({ hookNote: true });
const storedReferenceSchema = z.union([lifeReferenceSchema.extend({
  videos: z.array(lifeReferenceVideoSchema.extend({ analysis: storedAnalysisSchema })).min(LIFE_REFERENCE_MIN_SAMPLE),
}), legacyReferenceSchema]);
export type LifeReference = z.infer<typeof storedReferenceSchema>;
export type LifeReferenceAnalysis = z.infer<typeof storedAnalysisSchema>;
export type LifeReferenceVideo = z.infer<typeof lifeReferenceVideoSchema>;
type ReferenceSource = Omit<LifeReferenceVideo, "analysis"> & { language?: string };
export type LifeReferenceCandidate = ReferenceSource & { language: string };
export type TimedReferenceCue = { startSeconds: number; endSeconds: number; text: string };

/** Parses the target number of captioned videos. */
export function parseLifeReferenceArg(arg: string): number {
  if (arg === "lifereference") return LIFE_REFERENCE_DEFAULT_COUNT;
  const match = /^lifereference:([1-9]\d*)$/.exec(arg);
  const count = Number(match?.[1]);
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Cần lifereference[:số nguyên dương].");
  return count;
}

type ReferenceSelection<T extends ReferenceSource> = {
  candidates: readonly T[];
  ownChannelIds: readonly string[];
  count: number;
};

/** Rank a channel's first video before any channel's second, breaking ties by views. */
function rankReferenceSources<T extends ReferenceSource>({ candidates, ownChannelIds }: ReferenceSelection<T>): T[][] {
  const ownChannels = new Set(ownChannelIds);
  const unique = new Map<string, T>();
  for (const video of candidates) {
    const minutes = video.durationSeconds / SECONDS_PER_MINUTE;
    if (ownChannels.has(video.channelId) || minutes < MIN_STORY_MINUTES || minutes > MAX_STORY_MINUTES) continue;
    if ((video.language && video.language !== "unknown" && !/^vi(?:-|$)/i.test(video.language)) || !Number.isFinite(video.views) || video.views < 0) continue;
    if (EXCLUDED_SOURCE.test(video.title.normalize("NFC")) || EXCLUDED_SOURCE.test(video.channel.normalize("NFC"))) continue;
    if (!/(chuyện|truyện|mẹ chồng|con bất hiếu|chồng phụ bạc)/iu.test(`${video.title} ${video.channel}`)) continue;
    if (/(truyện ma|kinh dị|tâm linh|tu tiên|tiên hiệp|huyền huyễn|kiếm hiệp|trinh thám|ngôn tình|xuyên không)/iu.test(video.title)) continue;
    if (!unique.has(video.id)) unique.set(video.id, video);
  }
  const ranked = [...unique.values()].sort((a, b) => b.views - a.views || a.id.localeCompare(b.id));
  const rounds: T[][] = [];
  const channelCounts = new Map<string, number>();
  for (const video of ranked) {
    const previous = channelCounts.get(video.channelId) ?? 0;
    rounds[previous] ??= [];
    rounds[previous].push(video);
    channelCounts.set(video.channelId, previous + 1);
  }
  return rounds;
}

/** Reserve extra search results so a missing caption does not spend its channel's quota. */
export function selectCaptionCandidates(input: ReferenceSelection<LifeReferenceCandidate>): LifeReferenceCandidate[] {
  return rankReferenceSources(input).flat().slice(0, input.count);
}

/** Enforce the channel limit on stored batches, including those fetched by older versions. */
export function selectLifeReferenceVideos<T extends ReferenceSource>(input: ReferenceSelection<T>): T[] {
  return rankReferenceSources(input).slice(0, LIFE_REFERENCE_CHANNEL_LIMIT).flat().slice(0, input.count);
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
    const parsed = storedReferenceSchema.safeParse(row?.value);
    if (!parsed.success) return null;
    const reference = parsed.data;
    if (reference.version !== 2) return reference;
    return { ...reference, lesson: buildLifeReferenceLesson(reference.videos.map(video => video.analysis)) };
  } catch {
    return null;
  }
}

type ReferenceCopyCheckInput = { derived: string; sourceText: string };
/** Reject copying any eight consecutive source words into a derived record. */
export function copiesReferenceTranscript(copyCheck: ReferenceCopyCheckInput): boolean {
  const normalizeWords = (text: string) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const source = ` ${normalizeWords(copyCheck.sourceText).join(" ")} `;
  const words = normalizeWords(copyCheck.derived);
  for (let index = 0; index + SOURCE_COPY_WORD_COUNT <= words.length; index++) {
    if (source.includes(` ${words.slice(index, index + SOURCE_COPY_WORD_COUNT).join(" ")} `)) return true;
  }
  return false;
}
