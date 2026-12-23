import { textProvider } from "@/lib/ai";
import type { ChannelId } from "@/lib/crew/channel-style";
import { runAnalyst } from "./crew/analyst-job";

/** Đầu vào vòng Analyst của job daily. */
export interface AnalystDailyRun {
  /** Kênh đang chạy đoàn phim AI, mỗi kênh phân tích riêng. */
  channels: readonly ChannelId[];
  /** True khi AI đang tạm ngưng: dừng trước kênh kế tiếp. */
  isPaused: () => Promise<boolean>;
}

/**
 * Vòng cải tiến Analyst (spec §9) cho các kênh, chạy trong job daily (không thêm cron Vercel).
 * @param run - kênh cần phân tích và cờ tạm ngưng
 * @remarks Lỗi một kênh chỉ cảnh báo, không chặn kênh khác hay job daily.
 */
export async function runAnalystDaily({ channels, isPaused }: AnalystDailyRun): Promise<void> {
  for (const channel of channels) {
    if (await isPaused()) {
      return;
    }

    const provider = textProvider();
    await runAnalyst({ channel, provider }).catch((error) => warnAnalystFailure({ channel, error }));
  }
}

interface AnalystFailure {
  channel: ChannelId;
  error: unknown;
}

function warnAnalystFailure({ channel, error }: AnalystFailure) {
  const reason = error instanceof Error ? error.message : error;
  console.warn(`⚠ Analyst (${channel}):`, reason);
}
