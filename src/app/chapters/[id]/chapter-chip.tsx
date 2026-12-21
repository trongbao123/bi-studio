import { CHIP_TONE_IDLE } from "@/lib/story/constants/chapter-page.constant";

/** Đầu vào chip trạng thái. */
interface ChapterChipProps {
  /** Tông màu: ok, warn, bad, run hoặc idle. */
  tone: string;
  /** Chữ trong chip; chip luôn có chữ, không chỉ màu. */
  label: string;
}

/**
 * Chip trạng thái màu + chữ của trang chương.
 * @param props - Tông màu và nhãn.
 * @returns Chip.
 */
export function ChapterChip({ tone, label }: ChapterChipProps) {
  const toneClass = tone === CHIP_TONE_IDLE ? "" : tone;

  return <span className={`ch-chip ${toneClass}`}><i />{label}</span>;
}
