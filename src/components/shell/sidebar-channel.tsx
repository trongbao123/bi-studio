"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { setViewChannelAction } from "@/app/actions";
import { ALL_CHANNELS_BRAND, ALL_CHANNELS_HINT, ALL_CHANNELS_LABEL, ALL_CHANNELS_VALUE, CHANNEL_BRANDS, FILTERED_CHANNEL_HINT, SIDE_ICON_SIZE } from "./constants/shell.constant";
import { ChannelMark, ChannelMenuList, type ChannelPickerCounts, type ChannelPickerOption } from "./sidebar-channel-menu";

/** Dữ liệu bộ chọn kênh của menu trái. */
export interface SidebarChannelPickerProps {
  /** Các kênh đang chạy. */
  options: ChannelPickerOption[];
  /** Kênh đang lọc; null = cả hai kênh. */
  current: string | null;
  /** Số việc cần chủ kênh theo kênh. */
  counts: ChannelPickerCounts;
}

/**
 * Bộ chọn kênh ở đầu menu trái: lọc mọi khối của trang Hôm nay theo cookie kênh.
 * @param props - kênh, kênh đang lọc và số việc
 * @returns nút chọn kênh kèm menu
 */
export function SidebarChannelPicker({ options, current, counts }: SidebarChannelPickerProps) {
  const [isOpen, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);
  const currentOption = options.find((option) => option.key === current);
  const brand = (current ? CHANNEL_BRANDS[current] : undefined) ?? ALL_CHANNELS_BRAND;
  const label = currentOption?.name ?? ALL_CHANNELS_LABEL;
  const hint = currentOption ? FILTERED_CHANNEL_HINT : ALL_CHANNELS_HINT;


  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const closeOutside = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  const pick = (value: string) => {
    setOpen(false);
    const isSame = value === (current ?? ALL_CHANNELS_VALUE);
    if (!isSame) {
      startTransition(() => setViewChannelAction(value));
    }
  };

  return (
    <div ref={rootRef} className="ui-channel-switch" data-pending={isPending}>
      <button type="button" className="ui-channel-trigger" aria-label={`Kênh: ${label}`} aria-haspopup="menu" aria-expanded={isOpen} onClick={() => setOpen((open) => !open)}>
        <ChannelMark brand={brand} />
        <span className="ui-mname"><b>{label}</b><small>{hint}</small></span>
        <ChevronDown size={SIDE_ICON_SIZE} aria-hidden="true" className="ui-mchevron" />
      </button>
      {isOpen && <ChannelMenuList options={options} current={current} counts={counts} onPick={pick} />}
    </div>
  );
}
