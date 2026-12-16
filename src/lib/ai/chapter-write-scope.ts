import { AsyncLocalStorage } from "node:async_hooks";

/** Suất viết chương đã giữ cho một chương trong một ngày VN. */
export type ChapterWriteSlot = {
  /** Khoá app_settings đếm của ngày VN đã giữ suất. */
  dayKey: string;
  /** Chương được tính suất. */
  chapterId: number;
  /** True khi lượt giữ này vừa tốn một suất mới; false khi chương đã giữ suất hôm nay (viết tiếp miễn phí). */
  fresh: boolean;
  /** Bật khi lượt gọi AI đầu tiên của chuỗi viết bắt đầu — từ đó lỗi không còn được hoàn suất. */
  aiStarted: boolean;
};

/** Suất của chuỗi viết đang chạy, để điểm gọi AI chung đánh dấu "AI đã chạy" mà không phải truyền tham số xuyên các tầng. */
const activeSlot = new AsyncLocalStorage<ChapterWriteSlot>();

/** Gọi ngay trước lượt gọi AI đầu tiên; ngoài chuỗi viết chương thì không làm gì. */
export function markChapterWriteAiStarted(): void {
  const slot = activeSlot.getStore();
  if (slot) {
    slot.aiStarted = true;
  }
}

/** Chạy `run` với `slot` là suất đang hoạt động. */
export function runInChapterWriteScope<T>(slot: ChapterWriteSlot, run: () => Promise<T>): Promise<T> {
  return activeSlot.run(slot, run);
}
