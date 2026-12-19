// Lưu sẵn tiến độ giờ xem 12 tháng (mốc kiếm tiền) của từng kênh, chạy trong Vercel Cron /api/cron/daily —
// CÙNG MẪU với video-insights-snapshot.ts/vidiq-stats.ts: đọc YouTube Analytics 1 lần/ngày rồi lưu vào
// app_settings, trang chủ chỉ đọc snapshot (không gọi Analytics lúc mở trang — "use cache" mặc định là
// in-memory, không giữ qua request trên Vercel serverless nên KHÔNG dùng được cho dữ liệu cần sống nhiều giờ).
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { channelOptions } from "./channel-filter";
import { MONETIZATION_GOAL_HOURS, monetizationProgress, type MonetizationProgress } from "./monetization";
import { channelDailyViews, channelWatchMinutes, type ChannelDailyView } from "./youtube-analytics";
import { channelSubscribers } from "./youtube-stats";
import { needsReconnect, YoutubeAuthError } from "./youtube";

export const MONETIZATION_SNAPSHOT_KEY = "yt_monetization_snapshot";
const WATCH_HOURS_WINDOW_DAYS = 365;
/** Số ngày gần nhất của biểu đồ lượt xem cấp kênh ở trang Kênh. */
const CHANNEL_DAILY_DAYS = 28;

/** `error` luôn tiếng Việt gọn, KHÔNG lộ chuỗi kỹ thuật gốc (vd "YouTube API 500 …", "Thiếu SECRETS_KEY"). */
export type ChannelMonetization = {
  /** Tiến độ giờ xem 12 tháng; `null` khi chưa đọc được. */
  progress: MonetizationProgress | null;
  /** `true` khi cần cấp lại quyền YouTube Analytics. */
  reconnect: boolean;
  /** Câu tiếng Việt cố định cho UI khi đọc tiến độ lỗi; `null` khi không lỗi. */
  error: string | null;
  /** Số người đăng ký; `undefined` ở snapshot cũ, `null` khi đọc lỗi. */
  subscribers?: number | null;
  /** Lượt xem cả kênh theo ngày (tối đa 28, tăng dần). `undefined` = snapshot cũ; `null` = đọc lỗi hoặc thiếu quyền. */
  daily?: ChannelDailyView[] | null;
};

/** Mốc sub của YouTube Partner Program (đi kèm 4.000 giờ xem). */
export const MONETIZATION_GOAL_SUBS = 1000;
export type MonetizationSnapshot = { at: number | null; channels: Record<string, ChannelMonetization> };

/** Đọc tiến độ giờ xem 12 tháng đã đồng bộ sẵn (ghi bởi `syncMonetizationSnapshot` trong cron) — không gọi YouTube. */
export async function readMonetizationSnapshot(): Promise<MonetizationSnapshot> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, MONETIZATION_SNAPSHOT_KEY));
  return (row?.value as MonetizationSnapshot | undefined) ?? { at: null, channels: {} };
}

/**
 * Snapshot cũ (trước khi có số sub) thiếu trường `subscribers` → đọc bù 1 lần và ghi lại, để thanh trên
 * không phải chờ tới lượt cron hôm sau. Đã có (kể cả null) thì không gọi YouTube.
 */
export async function withSubscribers(snapshot: MonetizationSnapshot): Promise<MonetizationSnapshot> {
  const missing = Object.entries(snapshot.channels).filter(([, entry]) => entry.subscribers === undefined);
  if (!missing.length) return snapshot;
  const filled = await Promise.all(missing.map(async ([key, entry]) => [key, { ...entry, subscribers: await channelSubscribers(key).catch(() => null) }] as const));
  const next = { ...snapshot, channels: { ...snapshot.channels, ...Object.fromEntries(filled) } };
  await save(next).catch(() => undefined);
  return next;
}

async function save(snapshot: MonetizationSnapshot) {
  await db().insert(appSettings).values({ key: MONETIZATION_SNAPSHOT_KEY, value: snapshot }).onConflictDoUpdate({ target: appSettings.key, set: { value: snapshot, updatedAt: new Date() } });
}

const UI_ERROR = { reconnect: "Cần quyền YouTube Analytics — kết nối lại kênh.", other: "Chưa đọc được giờ xem — thử lại ở lượt đồng bộ sau." };

/**
 * Đọc tiến độ 1 kênh. Lý do lỗi THẬT ghi ra log cron bằng `console.warn` (để chẩn đoán — vd filter/dimension
 * API sai cú pháp, hết quota, token hỏng) — KHÔNG đưa vào `error` trả ra (đó là câu tiếng Việt cố định cho UI).
 */
async function readChannel(channel: string): Promise<ChannelMonetization & { logReason: string | null }> {
  try {
    const minutes = await channelWatchMinutes(channel, WATCH_HOURS_WINDOW_DAYS);
    if (minutes === null) {
      const reconnect = await needsReconnect(channel);
      const logReason = reconnect ? "thiếu quyền YouTube Analytics" : "channelWatchMinutes trả null (không rõ lý do — kiểm needsReconnect)";
      return { progress: null, reconnect, error: reconnect ? UI_ERROR.reconnect : UI_ERROR.other, logReason };
    }
    return { progress: monetizationProgress(minutes), reconnect: false, error: null, logReason: null };
  } catch (error) {
    const reconnect = error instanceof YoutubeAuthError;
    const logReason = error instanceof Error ? error.message : String(error);
    return { progress: null, reconnect, error: reconnect ? UI_ERROR.reconnect : UI_ERROR.other, logReason };
  }
}

/**
 * Đọc lượt xem theo ngày của 1 kênh; lý do lỗi thật ra `console.warn`, không đưa vào snapshot.
 *
 * @param channel - Khoá kênh.
 * @returns Lượt xem theo ngày; `null` khi lỗi hoặc thiếu quyền, không ảnh hưởng tiến độ của kênh.
 */
async function readChannelDaily(channel: string): Promise<ChannelDailyView[] | null> {
  try {
    return await channelDailyViews(channel, CHANNEL_DAILY_DAYS);
  } catch (error) {
    const reason = error instanceof Error ? error.message : error;
    console.warn(`số theo ngày · kênh "${channel}" lỗi:`, reason);

    return null;
  }
}

/**
 * Đọc số người đăng ký của 1 kênh; lỗi thì ghi log và trả `null`.
 *
 * @param channel - Khoá kênh.
 * @returns Số đăng ký, hoặc `null` khi đọc lỗi.
 */
async function readChannelSubscribers(channel: string): Promise<number | null> {
  try {
    return await channelSubscribers(channel);
  } catch (error) {
    const reason = error instanceof Error ? error.message : error;
    console.warn(`số sub · kênh "${channel}" lỗi:`, reason);

    return null;
  }
}

/**
 * Đọc tiến độ, số đăng ký và lượt xem theo ngày của 1 kênh; ba nguồn độc lập, lỗi nguồn nào chỉ làm trống nguồn đó.
 *
 * @param key - Khoá kênh.
 * @returns Trạng thái kênh kèm `key` và `logReason` (lý do lỗi thật của tiến độ, để ghi log cron).
 */
async function readChannelSnapshotEntry(key: string) {
  const [monetization, subscribers, daily] = await Promise.all([readChannel(key), readChannelSubscribers(key), readChannelDaily(key)]);

  return { key, ...monetization, subscribers, daily };
}

/** Đọc tiến độ giờ xem 12 tháng của 2 kênh đang chạy và lưu vào snapshot. Lỗi 1 kênh không chặn kênh còn lại. */
export async function syncMonetizationSnapshot(): Promise<string> {
  try {
    const channels = await channelOptions(["lich-su", "chuyen-doi"]);
    const reads = channels.map(({ key }) => readChannelSnapshotEntry(key));
    const results = await Promise.all(reads);
    for (const { key, logReason } of results) {
      if (logReason) console.warn(`mốc kiếm tiền · kênh "${key}" lỗi: ${logReason}`);
    }
    const entries = results.map(({ key, progress, reconnect, error, subscribers, daily }) => [key, { progress, reconnect, error, subscribers, daily }] as const);
    await save({ at: Date.now(), channels: Object.fromEntries(entries) });
    const failed = results.filter((r) => r.logReason).length;
    return `mốc kiếm tiền: đã cập nhật ${channels.length} kênh${failed ? ` (${failed} kênh lỗi — xem log phía trên)` : ""}`;
  } catch (error) {
    console.warn("mốc kiếm tiền · lỗi toàn bộ:", error instanceof Error ? error.message : error);
    return `mốc kiếm tiền: lỗi — ${error instanceof Error ? error.message : error}`;
  }
}

export { MONETIZATION_GOAL_HOURS };
