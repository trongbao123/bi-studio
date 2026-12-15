/** Layout coordinates use the master 1080p canvas; scenery is softened before upscaling. */
export const RADIO_LAYOUT = {
  width: 1920, height: 1080, portraitWidth: 730, portraitHeight: 1030,
  captionSize: 98, captionMargin: 58, lineChars: 30, linesPerPage: 2,
  subscribeEvery: 180, subscribeAt: 6, subscribeSeconds: 7,
  backgroundWidth: 960, backgroundHeight: 540, panWidth: 1024, panPeriod: 16,
  maxLoopSeconds: 36, dissolveSeconds: 0.75, fadeShare: 4,
} as const;

/** Bounds CPU threads across native Linux and Docker on Apple Silicon. */
export const RADIO_ENCODER = ["-an", "-c:v", "libx264", "-threads", "3", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p"];

/** Giới hạn luồng xử lý filter khi nhiều đoạn nền chạy trên CPU của runner. */
export const RADIO_FILTER_THREADS = ["-filter_threads", "2", "-filter_complex_threads", "2"];

/** Voice samples are drawn as broad columns inside a high-contrast band on the 1080p canvas. */
export const RADIO_WAVE = {
  x: 994, y: 172, width: 640, height: 108, columns: 80, columnGap: 2,
  displayGain: 4, color: "0xffdd78", backdrop: "black@0.60", padding: 12,
} as const;

/** ASS coordinates and BGR colours for the channel masthead and animated subscribe button. */
export const RADIO_GRAPHICS = {
  title: "{\\an8\\pos(1314,10)\\clip(730,0,1910,155)\\q2\\fs118\\b1\\bord6\\shad4\\c&HEDFAFF&}",
  button: "{\\an7\\move(1094,386,1094,360,0,350)\\bord4\\shad4\\c&H2421CA&\\fad(350,450)\\p1}m 25 0 l 415 0 b 429 0 440 11 440 25 l 440 95 b 440 109 429 120 415 120 l 25 120 b 11 120 0 109 0 95 l 0 25 b 0 11 11 0 25 0",
  buttonLabel: "{\\an5\\move(1314,446,1314,420,0,350)\\fs75\\b1\\bord0\\shad1\\fad(350,450)}ĐĂNG KÝ",
} as const;
