import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { goneEndpoints, type PushAttempt } from "./delivery";
import type { PushMessage } from "./message";

const SEND_TIMEOUT_MS = 8_000;

export type PushSendResult = { configured: boolean; sent: number; removed: number; failed: number };

const NOT_CONFIGURED: PushSendResult = { configured: false, sent: 0, removed: 0, failed: 0 };

/** Thiếu một trong ba biến VAPID thì Web Push tắt im lặng — Telegram vẫn chạy bình thường. */
export function vapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

/** Gửi `message` tới mọi máy đã đăng ký; 404/410 thì xoá subscription. Không bao giờ ném lỗi. */
export async function sendWebPush(message: PushMessage): Promise<PushSendResult> {
  const vapid = vapidConfig();
  if (!vapid) return NOT_CONFIGURED;
  try {
    const webpush = (await import("web-push")).default;
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    const subs = await db().select().from(pushSubscriptions);
    const notification = JSON.stringify(message);
    const attempts = await Promise.all(
      subs.map(async (sub): Promise<PushAttempt & { ok: boolean }> => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, notification, { timeout: SEND_TIMEOUT_MS });
          return { endpoint: sub.endpoint, ok: true };
        } catch (e) {
          const statusCode = typeof e === "object" && e !== null && "statusCode" in e ? Number(e.statusCode) : undefined;
          return { endpoint: sub.endpoint, statusCode, ok: false };
        }
      }),
    );
    const gone = goneEndpoints(attempts);
    if (gone.length) await db().delete(pushSubscriptions).where(inArray(pushSubscriptions.endpoint, gone));
    const sent = attempts.filter((a) => a.ok).length;
    return { configured: true, sent, removed: gone.length, failed: attempts.length - sent - gone.length };
  } catch (e) {
    console.warn("Web Push lỗi:", e instanceof Error ? e.message : e);
    return { configured: true, sent: 0, removed: 0, failed: 0 };
  }
}

export type PushSubscriptionInput = { endpoint: string; p256dh: string; auth: string; userAgent: string | null };

/** Lưu máy mới; cùng `endpoint` thì cập nhật khoá (trình duyệt có thể đổi khoá khi đăng ký lại). */
export async function savePushSubscription(input: PushSubscriptionInput): Promise<void> {
  const { endpoint, ...fields } = input;
  await db().insert(pushSubscriptions).values({ endpoint, ...fields }).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: fields });
}

/** Xoá máy theo `endpoint` (người dùng tắt thông báo); không có thì bỏ qua. */
export async function removePushSubscription(endpoint: string): Promise<void> {
  await db().delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}

/** Số máy đang đăng ký nhận Web Push. */
export async function countPushSubscriptions(): Promise<number> {
  return (await db().select({ id: pushSubscriptions.id }).from(pushSubscriptions)).length;
}
