/** Trần thời gian và ngưỡng tắt của clip xem trước. */
export const SECTION_PREVIEW_LIMITS = {
  /** Một clip, tính cả ffmpeg và upload. */
  clipMs: 90_000,
  /** Thời gian đợi thêm ở cuối lượt ghép. */
  settleMs: 120_000,
  /** Số clip hỏng liên tiếp thì tắt clip cho cả lượt. */
  maxConsecutiveFailures: 3,
} as const;

/** Trần thời gian dọn clip, để GitHub treo không kẹt lượt dựng. */
export const SECTION_PREVIEW_DROP_TIMEOUT_MS = 60_000;

/** Tên clip xem trước trên release. */
export const SECTION_PREVIEW_NAME = /^preview-\d+\.mp4$/u;

/** Số chữ số tối thiểu trong tên clip. */
export const SECTION_PREVIEW_DIGITS = 2;

/** Cờ lọc hình của clip: một luồng, thu về rộng 640. */
export const SECTION_PREVIEW_PICTURE = ["-filter_threads", "1", "-vf", "scale=640:-2"] as const;

/** Cờ mã hoá clip: nhỏ, một luồng, phát được ngay. */
export const SECTION_PREVIEW_ENCODER = [
  "-threads", "1", "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-maxrate", "500k", "-bufsize", "1000k",
  "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-shortest", "-movflags", "+faststart",
] as const;
