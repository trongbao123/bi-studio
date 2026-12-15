/** Mốc câu tính bằng giây trên cùng trục thời gian của bản dựng. */
interface TimedCue {
  /** Giây bắt đầu, bao gồm cận trái. */
  start: number;
  /** Giây kết thúc, loại trừ cận phải. */
  end: number;
}

/** Cửa sổ nửa mở, áp dụng cho các câu tuần tự không chồng lấn. */
interface TimelineWindow<T extends TimedCue> {
  /** Câu theo thứ tự thời gian của bản nguồn. */
  cues: readonly T[];
  /** Giây bắt đầu, bao gồm cận trái. */
  start: number;
  /** Giây kết thúc, loại trừ cận phải. */
  end: number;
}

/** Tìm câu đầu giao viewport rồi chỉ sao chép các câu đang thấy. */
export function visibleCues<T extends TimedCue>({ cues, start, end }: TimelineWindow<T>): T[] {
  let first = 0;
  let upper = cues.length;
  while (first < upper) {
    const midpoint = (first + upper) / 2;
    const middle = Math.floor(midpoint);
    if (cues[middle].end <= start) first = middle + 1;
    else upper = middle;
  }
  let last = first;
  while (last < cues.length && cues[last].start < end) last++;
  const visible = cues.slice(first, last);

  return visible;
}

/** Đồng hồ hiển thị giờ khi thời lượng vượt 60 phút. */
export function mediaClock(time: number): string {
  const total = Math.floor(Math.max(0, time));
  const seconds = String(total % 60).padStart(2, "0");
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}:${seconds}`;

  const hours = Math.floor(minutes / 60);
  const remainder = String(minutes % 60).padStart(2, "0");

  return `${hours}:${remainder}:${seconds}`;
}

/** Mức mặc định trên màn hẹp bảo toàn 32 pixel theo thời lượng câu ngắn nhất. */
export function defaultTimelineScale(cues: readonly TimedCue[], mobile: boolean) {
  if (!mobile) return 6;

  const shortest = cues.reduce((seconds, cue) => Math.min(seconds, cue.end - cue.start), Infinity);
  const touchScale = Math.ceil(32 / shortest);

  return Math.max(24, touchScale);
}
