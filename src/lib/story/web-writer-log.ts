import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { WEB_WRITE_LOG_CAP, WEB_WRITE_LOG_KEY } from "./constants/web-writer.constant";
import type { WebWriteEventKind } from "./enums/WebWriteEventKind.enum";

/** Một dòng nhật ký viết bằng web. */
export interface WebWriteEvent {
  /** Lúc xảy ra (ISO). */
  at: string;
  /** Chương liên quan. */
  chapterId: number;
  /** Loại sự kiện. */
  kind: WebWriteEventKind;
  /** Web AI đang viết (gemini | chatgpt) khi biết. */
  site?: string;
  /** Hồi thứ mấy trong khung chat. */
  part?: number;
  /** Số từ đã gom sau sự kiện. */
  words?: number;
  /** Lỗi hoặc ghi chú. */
  message?: string;
}

/**
 * Thêm một sự kiện vào đầu nhật ký và cắt bớt phần cũ.
 * @param log - nhật ký hiện tại, mới nhất trước
 * @param event - sự kiện mới
 * @param cap - số sự kiện tối đa giữ lại
 * @returns nhật ký mới
 */
export function appendWebWriteEvent(log: WebWriteEvent[], event: WebWriteEvent, cap: number): WebWriteEvent[] {
  return [event, ...log].slice(0, cap);
}

/**
 * Đọc nhật ký viết bằng web.
 * @returns nhật ký, mới nhất trước; rỗng khi chưa có
 */
export async function readWebWriteLog(): Promise<WebWriteEvent[]> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, WEB_WRITE_LOG_KEY));
  const saved = row?.value as WebWriteEvent[] | undefined;

  return saved ?? [];
}

/**
 * Ghi một sự kiện viết bằng web vào nhật ký; lỗi ghi nhật ký không được làm hỏng lượt viết.
 * @param event - sự kiện, chưa có thời điểm
 */
export async function recordWebWriteEvent(event: Omit<WebWriteEvent, "at">): Promise<void> {
  try {
    const stamped: WebWriteEvent = { ...event, at: new Date().toISOString() };
    const log = appendWebWriteEvent(await readWebWriteLog(), stamped, WEB_WRITE_LOG_CAP);
    await db().insert(appSettings).values({ key: WEB_WRITE_LOG_KEY, value: log })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: log, updatedAt: new Date() } });
  } catch (error) {
    console.warn("[web-writer] không ghi được nhật ký:", error);
  }
}
