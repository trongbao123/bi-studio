// Kênh đang xem trên web (bộ chọn ở thanh bên): lưu cookie, các trang Xưởng truyện / Truyện / Video lọc theo đó.
// Chỉ là bộ lọc hiển thị — pipeline luôn chạy mọi kênh.
import { notInArray, sql, type SQL } from "drizzle-orm";
import { series } from "@/db/schema";
import { CHANNEL_NAME } from "./channel";
import { channelProfile } from "./channel-profile";
import { isChannelKey, listYoutubeChannels, MAIN_CHANNEL } from "./youtube";

export const CHANNEL_COOKIE = "view_channel";
export const ALL_CHANNELS = "all";

/**
 * Kênh giữ code nhưng ẩn khỏi giao diện (bộ chọn, "Tất cả"). Vẫn mở trực tiếp /videos/<id>, /series/<id>.
 *
 * @remarks Rỗng từ 12/12/2026: kênh gốc hiện lại để làm kênh phim tu tiên.
 */
export const HIDDEN_CHANNELS: ReadonlySet<string> = new Set<string>();

/** Giá trị cookie → kênh đang chọn; rỗng / "all" / sai khoá / kênh ẩn → null (tất cả). */
export function parseViewChannel(value: string | undefined): string | null {
  if (!value || value === ALL_CHANNELS || !isChannelKey(value) || HIDDEN_CHANNELS.has(value)) return null;
  return value;
}

/**
 * Kênh đang chọn; null = tất cả (không gồm kênh ẩn).
 * @returns luôn null: ô chọn kênh đã bỏ khỏi thanh trên (UI-FLOW), cookie cũ không được lọc ngầm các trang cũ mà không có lối gỡ.
 */
export async function viewChannel(): Promise<string | null> {
  return null;
}

/** Điều kiện lọc kênh cho truy vấn: chọn 1 kênh → đúng kênh đó; null → mọi kênh trừ kênh ẩn. */
export function visibleChannelFilter(channel: string | null): SQL {
  if (channel) return sql`${series.channel} = ${channel}`;
  return HIDDEN_CHANNELS.size ? notInArray(series.channel, [...HIDDEN_CHANNELS]) : sql`true`;
}

export type ChannelOption = { key: string; name: string; youtubeId: string | null };

/** Tên hiển thị: kênh gốc dùng tên YouTube lúc kết nối (đổi tên trên YouTube thì web theo), chưa có thì tên thương hiệu; kênh phụ dùng tên trong hồ sơ / tên YouTube. */
export function channelName(key: string, ytTitle?: string | null) {
  if (key === MAIN_CHANNEL) return ytTitle ?? CHANNEL_NAME;
  return channelProfile(key).youtubeTitle ?? ytTitle ?? key;
}

/** Các kênh để chọn: kênh đã kết nối + kênh có bộ truyện (chưa kết nối vẫn hiện), bỏ kênh ẩn. */
export async function channelOptions(seriesChannels: string[] = []): Promise<ChannelOption[]> {
  const connected = await listYoutubeChannels().catch(() => []);
  const keys = [...new Set([...connected.map((c) => c.key), ...seriesChannels])].filter((key) => !HIDDEN_CHANNELS.has(key));
  return keys.map((key) => {
    const auth = connected.find((c) => c.key === key)?.auth;
    return { key, name: channelName(key, auth?.channel), youtubeId: auth?.channelId ?? null };
  });
}
