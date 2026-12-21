"use client";

import { useEffect, useRef, useState } from "react";
import { WRITE_PROGRESS_POLL_MS, WRITE_PROGRESS_STALE_MS } from "@/lib/story/constants/write-progress.constant";
import { writeJustSettled } from "@/lib/story/chapter-page-state";
import { WriteProgressStatus } from "@/lib/story/enums/WriteProgressStatus.enum";
import type { WriteProgressView } from "@/lib/story/write-progress-query";
import { WriteProgressCard } from "./write-progress-card";

/** Một giây, nhịp cập nhật đồng hồ thời gian chạy. */
const CLOCK_TICK_MS = 1_000;

/** Đầu vào bảng tiến độ. */
interface WriteProgressPanelProps {
  /** Chỉ theo dõi một chương; bỏ trống để liệt kê mọi lượt đang viết. */
  chapterId?: number;
  /** Gọi một lần khi lượt viết đang chạy vừa kết thúc (xong hoặc lỗi), để trang tải lại bản mới. */
  onSettled?: () => void;
  /** Chỉ hiện thẻ của lượt đang chạy và còn cập nhật; lượt đã xong, lỗi hay treo do nơi khác hiển thị. */
  runningOnly?: boolean;
  /** Gọi khi việc có thẻ nào đang hiện hay không đổi, để nơi chứa tính lại kích thước. */
  onVisibleChange?: (visible: boolean) => void;
}

/**
 * Hỏi API tiến độ mỗi 10 giây (chỉ khi tab đang hiện) và hiện thẻ cho từng lượt; không có gì thì không chiếm chỗ.
 * @param props - Chương cần theo dõi, hàm gọi khi lượt viết vừa kết thúc và cờ chỉ hiện lượt đang chạy.
 * @returns Danh sách thẻ tiến độ hoặc null khi không có lượt nào.
 */
export function WriteProgressPanel({ chapterId, onSettled, runningOnly = false, onVisibleChange }: WriteProgressPanelProps) {
  const [items, setItems] = useState<WriteProgressView[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const wasRunning = useRef(false);
  const settledHandler = useRef(onSettled);

  useEffect(() => {
    settledHandler.current = onSettled;
  }, [onSettled]);

  useEffect(() => {
    const controller = new AbortController();
    const query = chapterId === undefined ? "" : `?chapterId=${chapterId}`;
    const load = async () => {
      if (document.visibilityState === "hidden") {
        return;
      }

      try {
        const response = await fetch(`/api/studio/write-progress${query}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) {
          return;
        }

        const body: { items: WriteProgressView[] } = await response.json();
        setItems(body.items);

        const settled = writeJustSettled(wasRunning.current, body.items);
        const running = body.items.some((item) => item.status === WriteProgressStatus.Running);

        wasRunning.current = running;

        if (settled) {
          settledHandler.current?.();
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          const reason = error instanceof Error ? error.message : String(error);
          console.warn("Không đọc được tiến độ viết, sẽ thử lại:", reason);
        }
      }
    };
    void load();
    const poll = setInterval(() => void load(), WRITE_PROGRESS_POLL_MS);
    const clock = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);

    return () => {
      controller.abort();
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [chapterId]);

  const isLive = (item: WriteProgressView) => item.status === WriteProgressStatus.Running && now - Date.parse(item.updatedAt) <= WRITE_PROGRESS_STALE_MS;
  const visible = runningOnly ? items.filter(isLive) : items;
  const hasVisible = visible.length > 0;
  const visibleHandler = useRef(onVisibleChange);

  useEffect(() => {
    visibleHandler.current = onVisibleChange;
    visibleHandler.current?.(hasVisible);
  }, [hasVisible, onVisibleChange]);

  if (!hasVisible) {
    return null;
  }

  return (
    <section aria-label="Đang viết" className="min-w-0 space-y-3">
      {chapterId === undefined && <h2 className="text-lg font-bold">Đang viết</h2>}
      {visible.map(item => <WriteProgressCard key={item.chapterId} progress={item} now={now} showTitle={chapterId === undefined} />)}
    </section>
  );
}
