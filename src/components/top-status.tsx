import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { TopStatusLive } from "@/components/top-status-live";
import { isAuthorized } from "@/lib/auth";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { topStatus } from "@/lib/usage-data";

/** Trang kênh trên YouTube (đổi kênh thì đặt YOUTUBE_CHANNEL_URL). */
import { CHANNEL_URL } from "@/lib/channel";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { channelUrlOf, getYoutubeAuth } from "@/lib/youtube";
import { MONETIZATION_GOAL_SUBS, readMonetizationSnapshot, withSubscribers } from "@/lib/monetization-snapshot";
import type { MoneyChip } from "@/components/top-status-live";

/** Tiến độ kiếm tiền từng kênh (snapshot cron ngày) — kênh đang xem, hoặc 2 kênh đang chạy khi xem "Tất cả kênh". */
async function moneyChips(view: string | null): Promise<MoneyChip[]> {
  const snapshot = await readMonetizationSnapshot().then(withSubscribers).catch(() => null);
  if (!snapshot) return [];
  const keys = view && view !== "main" ? [view] : ["chuyen-doi", "lich-su"];
  return keys.flatMap((key) => {
    const entry = snapshot.channels[key];
    if (!entry) return [];
    return [{ name: channelName(key), hours: entry.progress?.hours ?? null, goalHours: entry.progress?.goalHours ?? 4000,
      subs: entry.subscribers ?? null, goalSubs: MONETIZATION_GOAL_SUBS, at: snapshot.at }];
  });
}

/**
 * Thanh trên cùng: render lần đầu ở server, sau đó TopStatusLive nhận cập nhật realtime qua SSE (/api/live).
 * Gồm video đang render (bấm để mở) + đèn hạn mức từng AI (bấm sang trang Hạn mức) + tổng view + kênh YouTube.
 * Chỉ hiện khi đã đăng nhập — layout cũng bọc trang /login nên không được lộ dữ liệu ở đó.
 */
export async function TopStatus() {
  await connection();
  const password = process.env.ADMIN_PASSWORD;
  const user = process.env.ADMIN_USER;
  const authed =
    (await verifySession((await cookies()).get(SESSION_COOKIE)?.value, password, user)) ||
    isAuthorized((await headers()).get("authorization"), password, user);
  if (!authed) return null;

  const s = await topStatus().catch(() => null);
  if (!s) return null;
  const { channel, ...status } = s;
  // Đang lọc theo kênh phụ: nút YouTube mở đúng kênh đó.
  const view = await viewChannel();
  const money = await moneyChips(view);
  if (view && view !== "main") {
    const auth = await getYoutubeAuth(view).catch(() => null);
    return (
      <TopStatusLive
        initial={status}
        initialChannelStat={null}
        showViews={false}
        money={money}
        channel={auth ? channelName(view, auth.channel) : null}
        channelUrl={await channelUrlOf(view)}
      />
    );
  }
  // "Tất cả kênh": kênh gốc (tu tiên) đang ẩn → không hiện nút/lượt xem của nó.
  return <TopStatusLive initial={status} initialChannelStat={null} showViews={false} showChannel={false} money={money} channel={channel} channelUrl={CHANNEL_URL} />;
}
