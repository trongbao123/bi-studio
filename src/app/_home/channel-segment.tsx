"use client";

import { useTransition } from "react";
import { setViewChannelAction } from "@/app/actions";
import { ALL_CHANNELS_LABEL, ALL_CHANNELS_VALUE, CHANNEL_BRANDS, CHANNEL_SHORT_NAMES } from "@/components/shell/constants/shell.constant";
import type { ChannelPickerCounts, ChannelPickerOption } from "@/components/shell/sidebar-channel-menu";

/** Dữ liệu bộ lọc kênh dạng nút liền cho màn hẹp. */
export interface ChannelSegmentProps {
  /** Các kênh đang chạy. */
  options: ChannelPickerOption[];
  /** Kênh đang lọc; null = cả hai kênh. */
  current: string | null;
  /** Số việc theo kênh. */
  counts: ChannelPickerCounts;
}

/**
 * Bộ lọc kênh dạng nút liền, chỉ hiện dưới 1024px nơi menu trái không có.
 * @param props - kênh, kênh đang lọc và số việc
 * @returns nhóm nút lọc kênh
 */
export function ChannelSegment({ options, current, counts }: ChannelSegmentProps) {
  const [isPending, startTransition] = useTransition();
  const selected = current ?? ALL_CHANNELS_VALUE;
  const entries = [
    { value: ALL_CHANNELS_VALUE, label: ALL_CHANNELS_LABEL, count: counts.all, tone: "brand" },
    ...options.map((option) => ({ value: option.key, label: CHANNEL_SHORT_NAMES[option.key] ?? option.name, count: counts.byChannel[option.key] ?? 0, tone: CHANNEL_BRANDS[option.key]?.tone ?? "brand" })),
  ];

  const pick = (value: string) => {
    if (value !== selected) {
      startTransition(() => setViewChannelAction(value));
    }
  };

  return (
    <div className="ui-seg" role="group" aria-label="Lọc theo kênh" data-pending={isPending}>
      {entries.map((entry) => (
        <button key={`seg-${entry.value}`} type="button" aria-pressed={entry.value === selected} onClick={() => pick(entry.value)}>
          <i data-tone={entry.tone} aria-hidden="true" />{entry.label}<span>{entry.count}</span>
        </button>
      ))}
    </div>
  );
}
