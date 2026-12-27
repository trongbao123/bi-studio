import { createHash } from "node:crypto";
import path from "node:path";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { duration, ffmpeg } from "./ffmpeg";
import { chapterNarration } from "./narration";
import { downloadReleaseAsset } from "./release";

const KEY_PREFIX = "recorded_narration:";
const DURATION_TOLERANCE_SECONDS = 0.2;

const cueSchema = z.object({ start: z.number().min(0), end: z.number(), text: z.string().trim().min(1) });

const recordingSchema = z.object({
  version: z.literal(1),
  textHash: z.string().min(1),
  audioAssetId: z.number().int().positive(),
  seconds: z.number().positive(),
  voice: z.string().min(1),
  narrator: z.object({ gender: z.enum(["male", "female"]), age: z.number().int().positive() }),
  cues: z.array(cueSchema).min(1),
}).refine(hasOrderedCues, "mốc phụ đề lùi hoặc vượt thời lượng");

/** Bản thu chủ kênh đã duyệt: file trên release, phụ đề có mốc và người kể. */
export type RecordedNarration = z.infer<typeof recordingSchema>;

function hasOrderedCues({ cues, seconds }: { cues: z.infer<typeof cueSchema>[]; seconds: number }): boolean {
  let previousEnd = 0;
  for (const { start, end } of cues) {
    const isOrdered = start >= previousEnd && end > start;
    if (!isOrdered) {
      return false;
    }

    previousEnd = end;
  }

  return previousEnd <= seconds;
}

/**
 * @param videoId - ID video.
 * @returns Khoá `app_settings` chứa khai báo bản thu của video.
 */
export function recordedNarrationKey(videoId: number): string {
  return `${KEY_PREFIX}${videoId}`;
}

/**
 * @param content - Nội dung chương đọc từ DB.
 * @returns Mã băm phần chữ được đọc thành tiếng.
 */
export function narrationTextHash(content: string): string {
  const spokenText = chapterNarration(content);

  return createHash("sha256").update(spokenText).digest("hex");
}

async function storedRecording(videoId: number): Promise<unknown> {
  const key = recordedNarrationKey(videoId);
  const rows = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key));

  return rows.at(0)?.value;
}

/**
 * @param videoId - ID video.
 * @returns `true` khi video có khai báo bản thu, chưa xét khai báo đúng hay sai.
 */
export async function hasRecordedNarration(videoId: number): Promise<boolean> {
  const stored = await storedRecording(videoId);

  return Boolean(stored);
}

/**
 * Đọc khai báo bản thu và kiểm nó còn khớp chữ chương.
 * @param source - Video và nội dung chương đang dựng.
 * @returns Bản thu; `null` khi video không khai báo.
 * @throws Error khi khai báo hỏng hoặc chữ đã đổi sau khi thu, để lượt dựng không lùi về giọng máy.
 */
export async function loadRecordedNarration({ videoId, content }: { videoId: number; content: string }): Promise<RecordedNarration | null> {
  const stored = await storedRecording(videoId);
  if (!stored) {
    return null;
  }

  const recording = validRecording({ videoId, stored });
  if (recording.textHash !== narrationTextHash(content)) {
    throw new Error(`Bản thu không khớp chữ chương của video #${videoId}: thu lại hoặc bỏ khai báo bản thu.`);
  }

  return recording;
}

function validRecording({ videoId, stored }: { videoId: number; stored: unknown }): RecordedNarration {
  const parsed = recordingSchema.safeParse(stored);
  if (!parsed.success) {
    throw new Error(`Khai báo bản thu của video #${videoId} không hợp lệ: ${parsed.error.issues[0].message}`);
  }

  return parsed.data;
}

/**
 * Tải bản thu về thư mục dựng và đổi sang WAV.
 * @param source - Bản thu và thư mục dựng.
 * @returns File tiếng, thời lượng và phụ đề đã khai.
 * @throws Error khi file lệch thời lượng, vì phụ đề và hình sẽ trôi.
 */
export async function restoreRecordedNarration({ recording, dir }: { recording: RecordedNarration; dir: string }) {
  const { audioAssetId, seconds, cues } = recording;
  const source = path.join(dir, "recorded-narration.flac");
  const audio = path.join(dir, "narration.wav");

  await downloadReleaseAsset(audioAssetId, source);
  await ffmpeg(["-i", source, "-c:a", "pcm_s16le", audio]);

  const measured = await duration(audio);
  if (Math.abs(measured - seconds) > DURATION_TOLERANCE_SECONDS) {
    throw new Error(`Bản thu lệch thời lượng: file ${measured.toFixed(1)}s, khai báo ${seconds.toFixed(1)}s.`);
  }

  return { audio, seconds, cues };
}
