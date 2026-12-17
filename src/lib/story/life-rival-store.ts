import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { RIVAL_COMMENTS_KEY } from "./constants/life-rival-comment.constant";
import { RIVAL_CHANNELS_KEY, RIVAL_MEASURE_KEY, RIVAL_SAMPLES_DB_KEY, RIVAL_SAMPLES_HISTORY_KEY } from "./constants/life-rival.constant";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalCommentReaction } from "./enums/RivalCommentReaction.enum";
import { RivalNarration } from "./enums/RivalNarration.enum";
import type { RivalChannel } from "./life-rival-candidates";
import type { RivalCommentsDoc } from "./life-rival-comments";
import { popSampleHistory, pushSampleHistory, type RivalSampleHistoryEntry } from "./life-rival-samples";

/** Một kênh đối thủ đã lưu. */
const channelSchema = z.object({ channelId: z.string().min(1), name: z.string() });

/** Số đo một video đã lưu. */
const videoSchema = z.object({
  id: z.string().min(1), channelId: z.string(), channel: z.string(), title: z.string(), views: z.number(), minutes: z.number(), uploadedOn: z.string(),
  wordsTotal: z.number(), wordsPerMinute: z.number(), firstPersonEarly: z.number(), thirdPersonEarly: z.number(), firstPersonTotal: z.number(), thirdPersonTotal: z.number(),
  narration: z.enum(RivalNarration), quyViCount: z.number(), coBacCount: z.number(), greetingMinute: z.number().nullable(), ctaMinutes: z.array(z.number()),
  openingStyle: z.enum(OpeningStyle).nullable(), usedFor: z.array(z.string()),
});

/** Một lượt gom đã lưu. */
const measureDocSchema = z.object({ gatheredAt: z.string(), videos: z.array(videoSchema) });

/** Bình luận khán giả đã gom: thống kê chung, cụm lặp và bình luận nhiều lượt thích. */
const commentsDocSchema = z.object({
  gatheredAt: z.string(), videoCount: z.number(), total: z.number(),
  reactions: z.record(z.enum(RivalCommentReaction), z.number()),
  phrases: z.array(z.object({ phrase: z.string(), count: z.number() })),
  top: z.array(z.object({ videoId: z.string(), title: z.string(), text: z.string(), likes: z.number() })),
});

/** Lịch sử mẫu để hoàn tác. */
const historySchema = z.array(z.object({ savedAt: z.string(), list: z.array(z.string()) }));

/** Giá trị khoá prompt dạng danh sách. */
const samplesValueSchema = z.object({ list: z.array(z.string()) });

/** Số đo một video đã lưu cùng thông tin hiển thị. */
export type RivalVideoRecord = z.infer<typeof videoSchema>;

/** Kết quả một lượt gom đã lưu. */
export type RivalMeasureDoc = z.infer<typeof measureDocSchema>;

/** Dữ liệu trang Đối thủ. */
export interface RivalOverview {
  /** Lượt gom gần nhất; null khi chưa gom. */
  measure: RivalMeasureDoc | null;
  /** Mẫu đang nạp cho AI; null khi chưa có. */
  samples: string[] | null;
  /** Số bản mẫu cũ có thể hoàn tác. */
  undoCount: number;
  /** Bình luận khán giả lần gom gần nhất; null khi chưa gom. */
  comments: RivalCommentsDoc | null;
}

/** Ghi một lượt gom: mẫu mới và số đo. */
export interface RivalFeedWrite {
  /** Số đo các video đã gom. */
  measure: RivalMeasureDoc;
  /** Danh sách mẫu mới theo thứ tự khoá. */
  samples: string[];
}

/** Kết nối DB hoặc giao dịch đang mở. */
type Connection = ReturnType<typeof db>;

/** Giá trị jsonb thô của một khoá app_settings. */
async function readValue(connection: Connection, key: string): Promise<unknown> {
  const [row] = await connection.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key));

  return row?.value;
}

/** Ghi (upsert) giá trị của một khoá app_settings. */
async function writeValue(connection: Connection, key: string, value: unknown): Promise<void> {
  await connection.insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/** Danh sách mẫu hợp lệ trong giá trị khoá prompt; sai định dạng trả null. */
function parseSamples(value: unknown): string[] | null {
  const parsed = samplesValueSchema.safeParse(value);

  return parsed.success ? parsed.data.list : null;
}

/** Lịch sử mẫu hợp lệ; sai định dạng coi như rỗng. */
function parseHistory(value: unknown): RivalSampleHistoryEntry[] {
  const parsed = historySchema.safeParse(value);

  return parsed.success ? parsed.data : [];
}

/** Danh sách kênh đối thủ; null khi chưa khởi tạo. */
export async function readRivalChannels(): Promise<RivalChannel[] | null> {
  const value = await readValue(db(), RIVAL_CHANNELS_KEY);
  const parsed = z.array(channelSchema).safeParse(value);

  return parsed.success ? parsed.data : null;
}

/** Lưu danh sách kênh đối thủ. */
export async function saveRivalChannels(channels: readonly RivalChannel[]): Promise<void> {
  await writeValue(db(), RIVAL_CHANNELS_KEY, channels);
}

/** Mẫu đang nạp trong khoá prompt; null khi chưa có hoặc sai định dạng. */
export async function readRivalSamples(): Promise<string[] | null> {
  const value = await readValue(db(), RIVAL_SAMPLES_DB_KEY);
  const samples = parseSamples(value);

  return samples;
}

/** Dữ liệu cho trang Đối thủ; dữ liệu hỏng coi như chưa có. */
export async function readRivalOverview(): Promise<RivalOverview> {
  const rows = await db().select({ key: appSettings.key, value: appSettings.value }).from(appSettings)
    .where(inArray(appSettings.key, [RIVAL_MEASURE_KEY, RIVAL_SAMPLES_DB_KEY, RIVAL_SAMPLES_HISTORY_KEY, RIVAL_COMMENTS_KEY]));
  const entries = rows.map((row): [string, unknown] => [row.key, row.value]);
  const byKey = new Map(entries);
  const measure = measureDocSchema.safeParse(byKey.get(RIVAL_MEASURE_KEY));
  const samples = parseSamples(byKey.get(RIVAL_SAMPLES_DB_KEY));
  const history = parseHistory(byKey.get(RIVAL_SAMPLES_HISTORY_KEY));
  const comments = commentsDocSchema.safeParse(byKey.get(RIVAL_COMMENTS_KEY));

  const overview: RivalOverview = { measure: measure.success ? measure.data : null, samples, undoCount: history.length, comments: comments.success ? comments.data : null };

  return overview;
}

/** Ghi bình luận khán giả của lượt gom gần nhất (thay bản cũ). */
export async function saveRivalComments(doc: RivalCommentsDoc): Promise<void> {
  await writeValue(db(), RIVAL_COMMENTS_KEY, doc);
}

/** Ghi mẫu mới và số đo trong một giao dịch; mẫu đang nạp được đẩy vào lịch sử để hoàn tác. */
export async function saveRivalFeed({ measure, samples }: RivalFeedWrite): Promise<void> {
  await withReservedTransaction(async tx => {
    const current = parseSamples(await readValue(tx, RIVAL_SAMPLES_DB_KEY));
    const history = parseHistory(await readValue(tx, RIVAL_SAMPLES_HISTORY_KEY));
    if (current) {
      await writeValue(tx, RIVAL_SAMPLES_HISTORY_KEY, pushSampleHistory(history, { savedAt: measure.gatheredAt, list: current }));
    }
    await writeValue(tx, RIVAL_SAMPLES_DB_KEY, { list: samples });
    await writeValue(tx, RIVAL_MEASURE_KEY, measure);
  });
}

/** Khôi phục bản mẫu gần nhất trong lịch sử; trả false khi không còn bản nào. */
export async function undoRivalSamples(): Promise<boolean> {
  return withReservedTransaction(async tx => {
    const history = parseHistory(await readValue(tx, RIVAL_SAMPLES_HISTORY_KEY));
    const undone = popSampleHistory(history);
    if (!undone) {
      return false;
    }

    await writeValue(tx, RIVAL_SAMPLES_DB_KEY, { list: undone.restored });
    await writeValue(tx, RIVAL_SAMPLES_HISTORY_KEY, undone.remaining);

    return true;
  });
}
