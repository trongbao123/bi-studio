import { toPushMessage } from "@/lib/push/message";
import { sendWebPush } from "@/lib/push/send";

/**
 * Gửi tin tới điện thoại người dùng: Telegram + Web Push (PWA trên màn hình chính) song song. Thiếu cấu hình
 * kênh nào thì kênh đó bỏ qua; lỗi gửi chỉ log, không làm hỏng việc chính. Trả `true` khi Telegram đã NHẬN tin
 * (API trả `ok`), `false` ở mọi trường hợp khác (thiếu cấu hình, lỗi mạng, Telegram từ chối) — gọi nơi cần biết
 * chắc tin đã gửi trước khi đánh dấu một việc là "đã báo" (vd `pipeline/crew/daily-brief.ts` chỉ lưu `daily_brief`
 * sau khi gửi được). Kết quả Web Push không ảnh hưởng giá trị trả về.
 */
export async function notify(text: string): Promise<boolean> {
  const [telegramOk] = await Promise.all([sendTelegram(text), sendWebPush(toPushMessage(text, WEB_URL))]);
  return telegramOk;
}

/**
 * Gửi tin tới mọi kênh và cho biết có kênh nào NHẬN không (Telegram ok hoặc ít nhất một máy nhận push).
 * @param text - nội dung tin
 * @returns true khi có ít nhất một kênh nhận
 */
export async function notifyDelivered(text: string): Promise<boolean> {
  const [telegramOk, push] = await Promise.all([sendTelegram(text), sendWebPush(toPushMessage(text, WEB_URL))]);

  return telegramOk || push.sent > 0;
}

async function sendTelegram(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
    });
    if (!res.ok) {
      console.warn("Telegram lỗi:", res.status, await res.text());
      return false;
    }
    return true;
  } catch (e) {
    console.warn("Telegram lỗi:", e);
    return false;
  }
}

export const WEB_URL = process.env.WEB_URL ?? "https://ma-ton-studio.vercel.app";

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
