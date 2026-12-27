/** Trần thời gian và ngưỡng tắt của clip xem trước. */
export const SECTION_PREVIEW_LIMITS = {
  /** Trần thấp nhất của một clip, tính cả ffmpeg và upload. */
  minClipMs: 90_000,
  /** Trần cao nhất của một clip; giữa hai trần thì bằng thời lượng đoạn. */
  maxClipMs: 300_000,
  /** Thời gian đợi thêm ở cuối lượt ghép. */
  settleMs: 180_000,
  /** Số clip hỏng liên tiếp thì tắt clip cho cả lượt. */
  maxConsecutiveFailures: 3,
} as const;

/** Trần thời gian dọn clip, để GitHub treo không kẹt lượt dựng. */
export const SECTION_PREVIEW_DROP_TIMEOUT_MS = 60_000;

/** Tên clip xem trước trên release. */
export const SECTION_PREVIEW_NAME = /^preview-\d+\.mp4$/u;

/** Số chữ số tối thiểu trong tên clip. */
export const SECTION_PREVIEW_DIGITS = 2;

/** Cờ đọc đoạn nguồn: giải mã một luồng, bỏ lọc khử khối. */
export const SECTION_PREVIEW_DECODER = ["-threads", "1", "-skip_loop_filter", "all"] as const;

/** Cờ lọc hình của clip: một luồng, 12 khung hình một giây, thu về rộng 640 kiểu nhanh. */
export const SECTION_PREVIEW_PICTURE = ["-filter_threads", "1", "-vf", "fps=12,scale=640:-2:flags=fast_bilinear"] as const;

/** Cờ mã hoá clip: nhỏ, một luồng, phát được ngay. */
export const SECTION_PREVIEW_ENCODER = [
  "-threads", "1", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "30", "-maxrate", "500k", "-bufsize", "1000k",
  "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-shortest", "-movflags", "+faststart",
] as const;
