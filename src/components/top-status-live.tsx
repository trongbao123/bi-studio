"use client";

import Link from "next/link";
import { aiStatusSummary, buildLamps, isImageQuotaExhausted } from "@/lib/live/lamps";
import { useLive } from "@/lib/live/store";
import type { LiveStatus } from "@/lib/live/types";

/** Trang Hệ thống, nơi xử lý cảnh báo. */
const SYSTEM_HREF = "/studio";

/** Trang Truyện, nơi xem việc khi máy bận mà không có video đang dựng. */
const STORIES_HREF = "/stories";

/** Chữ máy rảnh. */
const IDLE_TEXT = "Máy đang rảnh";

/** Chữ máy bận. */
const BUSY_TEXT = "Máy đang bận";

/** Chữ cảnh báo hết lượt vẽ ảnh. */
const IMAGE_EXHAUSTED_TEXT = "Ảnh AI hết lượt";

type Props = {
  /** Trạng thái server render lần đầu; SSE tới thì thay bằng bản mới. */
  initial: LiveStatus;
};

/**
 * Câu cảnh báo duy nhất trên thanh trên, hoặc null khi không có gì cần xử lý.
 * @param status - trạng thái máy và hạn mức AI
 * @returns câu cảnh báo
 */
function alertTextOf(status: LiveStatus): string | null {
  const lamps = buildLamps(status);
  if (isImageQuotaExhausted(lamps)) {
    return status.queued > 0 ? `${IMAGE_EXHAUSTED_TEXT} · ${status.queued} video đang chờ` : IMAGE_EXHAUSTED_TEXT;
  }

  const summary = aiStatusSummary(lamps);
  const needsAttention = summary.connected && !summary.ok;

  return needsAttention ? summary.text : null;
}

/**
 * Phần tương tác của thanh trên cùng: máy rảnh/bận và một cảnh báo hành động được — cập nhật realtime qua SSE.
 * @param props - trạng thái lúc server dựng trang
 * @returns thanh trạng thái
 */
export function TopStatusLive({ initial }: Props) {
  const live = useLive();
  const status = live.status ?? initial;
  const rendering = status.rendering;
  const isBusy = Boolean(rendering) || status.queued > 0;
  const busyHref = rendering ? `/videos/${rendering.id}` : STORIES_HREF;
  const alertText = alertTextOf(status);

  return (
    <div className="flex w-full min-w-0 items-center gap-2 sm:gap-3">
      <Link href={isBusy ? busyHref : STORIES_HREF} className="topbar-pill shrink-0">
        <span aria-hidden="true" className={`size-2 rounded-full ${isBusy ? "bg-gold" : "bg-jade"}`} />
        {isBusy ? BUSY_TEXT : IDLE_TEXT}
      </Link>
      {alertText && (
        <Link href={SYSTEM_HREF} data-top-alert className="topbar-pill topbar-pill-warn ml-auto min-w-0">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-gold" />
          <span className="truncate">{alertText}</span>
        </Link>
      )}
    </div>
  );
}
