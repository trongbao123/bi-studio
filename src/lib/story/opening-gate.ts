// Cổng mở đầu/kịch bản (LIFE-OPENING-GATE) — vị từ + Telegram dùng ở CẢ pipeline/daily.ts (writeSeries, chuyện
// đời/tiên hiệp) VÀ pipeline/history-script.ts (historyAutoStep, lịch sử) nên tách riêng khỏi service.ts (vừa
// tránh service.ts vượt ngưỡng dòng, vừa tránh 2 nơi tự định nghĩa lại cùng 1 quyết định). File lá (không phụ
// thuộc service.ts) để tránh import vòng — caller TRUYỀN gate đã đọc sẵn, không tự đọc lại từ DB.
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, type OpeningGateState } from "@/db/schema";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";

/**
 * Bộ còn chương "draft" chưa qua được cổng mở đầu/kịch bản ("blocked" = trượt luật, "pending" = chưa chấm) thì
 * KHÔNG viết chương mới cho bộ đó — review round 1 blocker: trước đây `writeSeries`/`historyAutoStep` vẫn viết
 * tiếp mỗi lượt daily dù chương cũ còn bị chặn (không tạo `videos` nên kho không bao giờ tăng), đốt token/quota
 * vô hạn cho tới khi chủ kênh duyệt tay hoặc sửa. Review round 2 #R2-1: PHẢI xét cả "pending" (không chỉ
 * "blocked") — vd Critic hết quota giữa lượt KẾT trả "pending", chỉ so trường `blocked` sẽ lách cổng ngược.
 */
export function hasUnresolvedOpeningGate(draftChapters: readonly { openingGate: OpeningGateState | null }[]): boolean {
  return draftChapters.some((c) => c.openingGate?.status === "blocked" || c.openingGate?.status === "pending");
}

/** Chương "draft" còn cổng mở đầu/kịch bản chưa qua (`hasUnresolvedOpeningGate`) NHƯNG chưa báo Telegram về
 * việc đứng vì cổng này (review round 2, minor) — dùng để báo ĐÚNG MỘT LẦN khi một bộ/sweep dừng lại, không
 * lặp lại mỗi lượt daily cho tới khi chủ kênh xử lý (hoặc cổng đổi sang trạng thái mới). */
export function unnotifiedUnresolvedOpeningGate<T extends { openingGate: OpeningGateState | null }>(draftChapters: readonly T[]): T[] {
  return draftChapters.filter((c) => (c.openingGate?.status === "blocked" || c.openingGate?.status === "pending") && !c.openingGate?.notifiedStuck);
}

/** Đánh dấu ĐÃ báo Telegram về việc đứng vì cổng mở đầu/kịch bản của chương này (giữ nguyên `status`/`reason`
 * của `openingGate` CALLER đã đọc sẵn — không tự đọc lại DB, tránh import vòng về service.ts) — gọi SAU KHI
 * gửi Telegram thành công, để lượt daily sau không báo lại cùng một cổng (review round 2, minor). */
export async function markOpeningGateNotifiedStuck(chapterId: number, openingGate: OpeningGateState | null): Promise<void> {
  if (!openingGate) return;
  await db().update(chapters).set({ openingGate: { ...openingGate, notifiedStuck: true } }).where(eq(chapters.id, chapterId));
}

/** Đầu vào `notifyUnresolvedOpeningGateOnce` — `noun` = "chương"/"kịch bản" cho đúng văn phong từng kênh. */
type NotifyUnresolvedOpeningGateInput = { seriesTitle: string; noun: string; draftChapters: readonly { id: number; openingGate: OpeningGateState | null }[] };

/**
 * Báo Telegram ĐÚNG MỘT LẦN cho từng chương "draft" còn cổng mở đầu/kịch bản chưa qua trong `draftChapters` —
 * dùng ở cả `pipeline/daily.ts` (writeSeries) và `pipeline/history-script.ts` (historyAutoStep) khi 1 bộ TẠM
 * DỪNG viết thêm vì còn chương blocked/pending (review round 2, minor: tránh spam Telegram mỗi lượt daily
 * trong khi bộ vẫn đứng vì CÙNG cổng, nhưng vẫn phải báo được ít nhất 1 lần — `markOpeningGateNotifiedStuck`).
 */
export async function notifyUnresolvedOpeningGateOnce(o: NotifyUnresolvedOpeningGateInput): Promise<void> {
  for (const c of unnotifiedUnresolvedOpeningGate(o.draftChapters)) {
    const reasonWord = c.openingGate?.status === "blocked" ? "trượt" : "chưa chấm";
    await notify(`⏸️ <b>${escapeHtml(o.seriesTitle)}</b> — ${o.noun} #${c.id} còn ${reasonWord} cổng mở đầu/kịch bản — TẠM DỪNG viết thêm, chờ chủ kênh xem 👉 ${WEB_URL}/chapters/${c.id}`);
    await markOpeningGateNotifiedStuck(c.id, c.openingGate);
  }
}
