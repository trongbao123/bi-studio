// Cảnh thẻ chữ: nền giấy cũ sẫm + hạt, vệt cọ đỏ quét ngang, chữ hiện dần — dùng cho mốc thời gian,
// con số gây sốc, câu trích sử liệu (học thẻ năm "1904年2月" của video mẫu).
import path from "node:path";
import type { Grade } from "@/lib/crew/channel-style";
import type { EdlShot } from "@/lib/crew/edl";
import type { Shot } from "@/lib/story/storyboard";
import { ffmpeg } from "./ffmpeg";
import { cameraFilterContinuous, gradeFilter } from "./scene-grade";

export const CARD_W = 1920;
export const CARD_H = 1080;
export const CARD_FPS = 25;

const PAPER = "0x2b2116";
const BRUSH = "0x9e1b14";
const TITLE_COLOR = "0xf3e6c8";
const SUBTITLE_COLOR = "0xd8c7a3";
const TITLE_SIZE = 110;
const SUBTITLE_SIZE = 44;
const BRUSH_W = 900;
const BRUSH_H = 120;
/** Vệt cọ quét xong, chữ hiện, rồi dòng phụ hiện. */
const BRUSH_SWEEP_SECONDS = 0.7;
const TITLE_IN = 0.6;
const SUBTITLE_IN = 1.3;
const FADE_SECONDS = 0.6;

const FONT_SERIF = path.resolve("pipeline/fonts/PlayfairDisplay-Black.ttf");
const FONT_SANS = path.resolve("pipeline/fonts/BeVietnamPro-Bold.ttf");
const filterPath = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:");
/** Chữ trong drawtext: ffmpeg hiểu `:` là ngăn tham số, `\` là thoát, `'` là ngoặc. */
const escapeText = (s: string) => s.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\u2019").replace(/%/g, "\\%");

/** Ước bề rộng một chữ so với cỡ chữ (serif đậm, có dấu) và phần bề ngang khung tiêu đề được phép chiếm. */
const GLYPH_WIDTH_RATIO = 0.62;
const TITLE_MAX_WIDTH_RATIO = 0.86;
const TITLE_MAX_WIDTH = CARD_W * TITLE_MAX_WIDTH_RATIO;

/** Cỡ chữ tiêu đề: tiêu đề dài thì co lại cho vừa khung thay vì tràn mép. */
export const cardTitleSize = (title: string) => Math.min(TITLE_SIZE, Math.floor(TITLE_MAX_WIDTH / (Math.max(1, [...title].length) * GLYPH_WIDTH_RATIO)));

/** Máy quay/tông màu EDL cho một thẻ chữ — không truyền thì giữ nguyên hành vi cũ (đứng yên, không áp màu). */
export type CardStyle = { camera?: EdlShot["camera"]; grade?: Grade };

/**
 * Chuỗi filter dựng một thẻ chữ (tách riêng để test không cần chạy ffmpeg).
 * Không có tiêu đề thì KHÔNG vẽ vệt cọ — vệt đỏ trơn không chữ là lỗi thấy ở video #10094 (thẻ lùi cấp từ cảnh tranh/bản đồ).
 */
export function cardFilterGraph(shot: Shot, style: CardStyle = {}): string {
  const seconds = Math.max(0.5, shot.end - shot.start);
  const title = shot.title?.trim() ?? "";
  const paper = `color=c=${PAPER}:s=${CARD_W}x${CARD_H}:d=${seconds}:r=${CARD_FPS},noise=alls=6:allf=t`;
  const parts = [paper];
  if (title) {
    const brush = `color=c=${BRUSH}:s=${BRUSH_W}x${BRUSH_H}:d=${seconds}:r=${CARD_FPS},format=yuva444p`;
    // GEQ cung cấp thời gian theo khung để quét alpha trong phạm vi vệt cọ.
    const reveal = `geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='235*lt(X,W*min(1,T/${BRUSH_SWEEP_SECONDS}))'`;
    parts[0] = `${paper}[paper];${brush},${reveal}[brush];[paper][brush]overlay=x=(W-w)/2:y=H/2-70`;
    parts.push(
      `drawtext=fontfile='${filterPath(FONT_SERIF)}':text='${escapeText(title)}':fontsize=${cardTitleSize(title)}:fontcolor=${TITLE_COLOR}:x=(w-tw)/2:y=h/2-text_h/2-10:alpha='min(1,max(0,(t-${TITLE_IN})/${FADE_SECONDS}))'`,
    );
  }
  if (shot.subtitle) {
    const y = title ? "h/2+90" : "(h-text_h)/2";
    parts.push(
      `drawtext=fontfile='${filterPath(FONT_SANS)}':text='${escapeText(shot.subtitle)}':fontsize=${SUBTITLE_SIZE}:fontcolor=${SUBTITLE_COLOR}:x=(w-tw)/2:y=${y}:alpha='min(1,max(0,(t-${SUBTITLE_IN})/${FADE_SECONDS}))'`,
    );
  }
  if (style.grade) parts.push(gradeFilter(style.grade));
  // Nguồn thẻ là `color=...` + `drawtext` tiến hoá theo `t` (khung nào cũng khác) — PHẢI dùng chế độ liên tục
  // (`cameraFilterContinuous`, d=1), không phải `cameraFilter` (d=frames) vốn chỉ dành cho ảnh tĩnh lặp lại
  // (zoompan d=frames đọc 1 khung vào rồi lặp — đứng hình ở khung đầu, chữ không bao giờ hiện).
  if (style.camera) parts.push(cameraFilterContinuous(style.camera, Math.round(seconds * CARD_FPS), CARD_W, CARD_H));
  parts.push("vignette=PI/4.5", "format=yuv420p");
  return parts.filter(Boolean).join(",");
}

export type CardScene = { shot: Shot; out: string } & CardStyle;

/** Dựng cảnh thẻ chữ ra mp4. */
export async function renderCardScene({ shot, out, camera, grade }: CardScene) {
  const seconds = Math.max(0.5, shot.end - shot.start);
  await ffmpeg(["-f", "lavfi", "-i", cardFilterGraph(shot, { camera, grade }), "-t", String(seconds), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out]);
}
