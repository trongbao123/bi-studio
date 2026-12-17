"use client";

import { useEffect, useState } from "react";
import { WRITE_PROGRESS_POLL_MS } from "@/lib/story/constants/write-progress.constant";
import type { WriteProgressView } from "@/lib/story/write-progress-query";
import { WriteProgressCard } from "./write-progress-card";

/** Một giây, nhịp cập nhật đồng hồ thời gian chạy. */
const CLOCK_TICK_MS = 1_000;

/** Đầu vào bảng tiến độ. */
interface WriteProgressPanelProps {
  /** Chỉ theo dõi một chương; bỏ trống để liệt kê mọi lượt đang viết. */
  chapterId?: number;
}

/** Hỏi API tiến độ mỗi 10 giây (chỉ khi tab đang hiện) và hiện thẻ cho từng lượt; không có gì thì không chiếm chỗ. */
export function WriteProgressPanel({ chapterId }: WriteProgressPanelProps) {
  const [items, setItems] = useState<WriteProgressView[]>([]);
  const [now, setNow] = useState(() => Date.now());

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

  if (!items.length) {
    return null;
  }

  return (
    <section aria-label="Đang viết" className="min-w-0 space-y-3">
      {chapterId === undefined && <h2 className="text-lg font-bold">Đang viết</h2>}
      {items.map(item => <WriteProgressCard key={item.chapterId} progress={item} now={now} showTitle={chapterId === undefined} />)}
    </section>
  );
}
