import { ALL_CHANNELS_BRAND, ALL_CHANNELS_LABEL, ALL_CHANNELS_VALUE, CHANNEL_BRANDS } from "./constants/shell.constant";
import type { ChannelBrand } from "./interfaces/channel-brand.interface";

/** Một kênh có thể chọn. */
export interface ChannelPickerOption {
  /** Khoá kênh. */
  key: string;
  /** Tên hiển thị. */
  name: string;
}

/** Số việc cần chủ kênh theo kênh và tổng. */
export interface ChannelPickerCounts {
  /** Tổng ở mọi kênh. */
  all: number;
  /** Số việc theo khoá kênh. */
  byChannel: Record<string, number>;
}

/** Dữ liệu danh sách chọn kênh. */
export interface ChannelMenuListProps {
  /** Các kênh đang chạy. */
  options: ChannelPickerOption[];
  /** Kênh đang lọc; null = cả hai kênh. */
  current: string | null;
  /** Số việc theo kênh. */
  counts: ChannelPickerCounts;
  /** Gọi khi chọn một mục; nhận khoá kênh hoặc "all". */
  onPick: (key: string) => void;
}

/** Dữ liệu một mục chọn kênh. */
interface MenuEntry {
  /** Khoá gửi lên server. */
  value: string;
  /** Tên hiện. */
  label: string;
  /** Số việc. */
  count: number;
  /** Logo. */
  brand: ChannelBrand;
}

/**
 * Ô logo tròn góc của một kênh.
 * @param props - logo của kênh
 * @returns ô logo
 */
export function ChannelMark({ brand }: { brand: ChannelBrand }) {
  return <span className="ui-mark" data-tone={brand.tone} aria-hidden="true">{brand.mark}</span>;
}

/**
 * Danh sách chọn kênh: "Cả hai kênh" rồi từng kênh, mỗi mục kèm số việc căn phải.
 * @param props - kênh, kênh đang chọn, số việc và hàm chọn
 * @returns menu chọn kênh
 */
export function ChannelMenuList({ options, current, counts, onPick }: ChannelMenuListProps) {
  const allEntry: MenuEntry = { value: ALL_CHANNELS_VALUE, label: ALL_CHANNELS_LABEL, count: counts.all, brand: ALL_CHANNELS_BRAND };
  const channelEntries = options.map((option): MenuEntry => ({
    value: option.key, label: option.name, count: counts.byChannel[option.key] ?? 0, brand: CHANNEL_BRANDS[option.key] ?? ALL_CHANNELS_BRAND,
  }));
  const selectedValue = current ?? ALL_CHANNELS_VALUE;

  return (
    <div role="menu" aria-label="Chọn kênh" className="ui-channel-menu">
      {[allEntry, ...channelEntries].map((entry) => (
        <button key={`ch-${entry.value}`} type="button" role="menuitemradio" aria-checked={entry.value === selectedValue} onClick={() => onPick(entry.value)}>
          <ChannelMark brand={entry.brand} />
          <span className="ui-mlabel">{entry.label}</span>
          <span className="ui-mcount">{entry.count}</span>
        </button>
      ))}
    </div>
  );
}
