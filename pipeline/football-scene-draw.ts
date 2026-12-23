import path from "node:path";
import { Resvg, renderAsync } from "@resvg/resvg-js";
import { FONT_BODY, SCENE_FONT_FILES } from "@/lib/football/constants/scene-style.constant";
import type { SceneMotionType } from "@/lib/football/enums/SceneMotionType.enum";
import { TextAnchor } from "@/lib/football/enums/TextAnchor.enum";

const ASCENT_RATIO = 1.2;
const LINE_HEIGHT_RATIO = 1.45;
const SIZE_STEP = 4;
const ELLIPSIS = "…";
const MEASURE_CANVAS = 8;

/** Một dòng chữ sẽ vẽ, kèm bề ngang được phép. */
export interface SceneText {
  /** Chữ. */
  text: string;
  /** Cỡ chữ (px). */
  size: number;
  /** Họ font. */
  family: string;
  /** Bề ngang tối đa (px). */
  maxWidth: number;
}

/** Vùng chữ nhật trên khung hình. */
export interface Box {
  /** Mép trái. */
  x: number;
  /** Mép trên. */
  y: number;
  /** Bề ngang. */
  width: number;
  /** Chiều cao. */
  height: number;
}

/** Một lớp hình vẽ riêng để cho hiện dần. */
export interface SceneLayer {
  /** Vùng lớp chiếm trên khung. */
  box: Box;
  /** Phần tử SVG theo toạ độ khung. */
  body: string;
  /** Chữ có trong lớp. */
  texts: SceneText[];
  /** Giây bắt đầu hiện, tính từ đầu cảnh. */
  at: number;
  /** Giây ẩn đi; bỏ trống thì ở lại tới hết cảnh. */
  until?: number;
  /** Chuyển động của lớp; bỏ trống thì chỉ hiện dần. */
  motion?: LayerMotion;
}

/** Chuyển động của một lớp, tính từ lúc lớp hiện. */
export interface LayerMotion {
  /** Kiểu chuyển động. */
  type: SceneMotionType;
  /** Độ lệch ngang ban đầu (px). */
  dx?: number;
  /** Độ lệch dọc ban đầu (px). */
  dy?: number;
  /** Thời gian đi tới chỗ, hoặc chu kỳ lặp (giây). */
  seconds?: number;
  /** Biên độ: px cho nhấp nhô và cung, radian cho xoay. */
  amount?: number;
  /** Các điểm phải đi qua, là độ lệch so với vị trí lớp. */
  points?: readonly { x: number; y: number }[];
}

/** Yêu cầu vẽ một khối chữ tự co và xuống dòng. */
export interface TextBlock {
  /** Vùng chứa khối. */
  box: Box;
  /** Chữ. */
  text: string;
  /** Họ font. */
  family: string;
  /** Cỡ chữ lớn nhất. */
  size: number;
  /** Cỡ chữ nhỏ nhất; vẫn không vừa thì cắt bớt. */
  minSize: number;
  /** Số dòng tối đa. */
  maxLines: number;
  /** Màu chữ. */
  color: string;
  /** Canh ngang. */
  anchor?: TextAnchor;
}

interface Wrapping {
  text: string;
  size: number;
  family: string;
  maxWidth: number;
}

interface Fit {
  lines: string[];
  size: number;
}

const widths = new Map<string, number>();

function fontOptions() {
  const fontFiles = SCENE_FONT_FILES.map((file) => path.resolve(file));

  return { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: FONT_BODY } };
}

/** Thoát chữ đưa vào SVG. */
export function escapeXml(text: string): string {
  const ampersands = text.replace(/&/g, "&amp;");
  const opened = ampersands.replace(/</g, "&lt;");
  const closed = opened.replace(/>/g, "&gt;");

  return closed.replace(/"/g, "&quot;");
}

/** Bề ngang thật của một dòng chữ với font sẽ dùng để vẽ. */
export function measureText({ text, size, family }: Omit<SceneText, "maxWidth">): number {
  const key = `${family}|${size}|${text}`;
  const known = widths.get(key);
  if (known !== undefined) {
    return known;
  }

  const content = escapeXml(text);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${MEASURE_CANVAS}" height="${MEASURE_CANVAS}"><text x="0" y="${size}" font-family="${family}" font-size="${size}">${content}</text></svg>`;
  const options = fontOptions();
  const bounds = new Resvg(svg, options).getBBox();
  const width = bounds?.width ?? 0;
  widths.set(key, width);

  return width;
}

/** Chia chữ thành các dòng vừa bề ngang; một từ dài hơn dòng thì đứng riêng. */
export function wrapText({ text, size, family, maxWidth }: Wrapping): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  for (const word of words) {
    const last = lines.at(-1);
    const joined = last === undefined ? word : `${last} ${word}`;
    const fits = last !== undefined && measureText({ text: joined, size, family }) <= maxWidth;
    if (fits) {
      lines[lines.length - 1] = joined;
    } else {
      lines.push(word);
    }
  }

  return lines;
}

function clipLine({ text, size, family, maxWidth }: Wrapping): string {
  let clipped = text;
  while (clipped.length > 1 && measureText({ text: `${clipped}${ELLIPSIS}`, size, family }) > maxWidth) {
    clipped = clipped.slice(0, -1).trimEnd();
  }

  return `${clipped}${ELLIPSIS}`;
}

function fitsBox({ lines, size, block }: Fit & { block: TextBlock }): boolean {
  const { box, family, maxLines } = block;
  const tall = lines.length * size * LINE_HEIGHT_RATIO > box.height;
  const wide = lines.some((line) => measureText({ text: line, size, family }) > box.width);
  const overflows = tall || wide;

  return lines.length <= maxLines && !overflows;
}

function truncated(block: TextBlock): Fit {
  const { box, text, family, maxLines, minSize: size } = block;
  const maxWidth = box.width;
  const all = wrapText({ text, size, family, maxWidth });
  const lineHeight = size * LINE_HEIGHT_RATIO;
  const rows = Math.floor(box.height / lineHeight);
  const capped = Math.min(maxLines, rows);
  const count = Math.max(1, capped);
  const kept = all.slice(0, count);
  const lastAt = all.length > count ? kept.length - 1 : -1;
  const lines = kept.map((line, at) => fittedLine({ text: line, size, family, maxWidth, isCut: at === lastAt }));

  return { lines, size };
}

function fittedLine({ isCut, ...line }: Wrapping & { isCut: boolean }): string {
  const needsCut = isCut || measureText(line) > line.maxWidth;

  return needsCut ? clipLine(line) : line.text;
}

/** Cỡ chữ lớn nhất làm khối chữ vừa vùng; không cỡ nào vừa thì cắt bớt ở cỡ nhỏ nhất. */
export function fitText(block: TextBlock): Fit {
  const { box, text, family } = block;
  const maxWidth = box.width;
  for (let size = block.size; size >= block.minSize; size -= SIZE_STEP) {
    const lines = wrapText({ text, size, family, maxWidth });
    if (fitsBox({ lines, size, block })) {
      return { lines, size };
    }
  }

  return truncated(block);
}

function anchorX({ box, anchor = TextAnchor.START }: TextBlock): number {
  const half = box.width / 2;
  const offsets = { [TextAnchor.START]: 0, [TextAnchor.MIDDLE]: half, [TextAnchor.END]: box.width };

  return box.x + offsets[anchor];
}

interface Placement {
  block: TextBlock;
  size: number;
  top: number;
}

function textElement({ line, at, placement }: { line: string; at: number; placement: Placement }): string {
  const { block, size, top } = placement;
  const { family, color, anchor = TextAnchor.START } = block;
  const x = anchorX(block);
  const offset = at * size * LINE_HEIGHT_RATIO;
  const baseline = top + size * ASCENT_RATIO + offset;
  const y = Math.round(baseline);
  const content = escapeXml(line);

  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${family}" font-size="${size}" fill="${color}">${content}</text>`;
}

/** Khối chữ đã co vừa, canh giữa theo chiều dọc trong vùng. */
export function textBlock(block: TextBlock): { body: string; texts: SceneText[] } {
  const { box, family } = block;
  const { lines, size } = fitText(block);
  const spare = box.height - lines.length * size * LINE_HEIGHT_RATIO;
  const top = box.y + Math.max(0, spare / 2);
  const placement = { block, size, top };
  const spans = lines.map((line, at) => textElement({ line, at, placement }));
  const texts = lines.map((line) => ({ text: line, size, family, maxWidth: box.width }));
  const body = spans.join("");

  return { body, texts };
}

/** Hình chữ nhật SVG, bo góc và độ mờ tuỳ chọn. */
export function rectSvg({ box, fill, radius = 0, opacity = 1 }: { box: Box; fill: string; radius?: number; opacity?: number }): string {
  return `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="${radius}" fill="${fill}" opacity="${opacity}"/>`;
}

interface Composition {
  box: Box;
  at?: number;
  until?: number;
  motion?: LayerMotion;
  shapes?: string;
  blocks?: TextBlock[];
}

/** Một lớp gồm hình và các khối chữ đã co vừa. */
export function composeLayer({ box, at = 0, until, motion, shapes = "", blocks = [] }: Composition): SceneLayer {
  const drawn = blocks.map(textBlock);
  const words = drawn.map((block) => block.body);
  const texts = drawn.flatMap((block) => block.texts);
  const body = `${shapes}${words.join("")}`;

  return { box, at, until, motion, body, texts };
}

/** Vẽ phần SVG trong `box` ra PNG, không chặn event loop. */
export async function rasterize({ body, box, outputWidth }: { body: string; box: Box; outputWidth?: number }): Promise<Buffer> {
  const { x, y, width, height } = box;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}">${body}</svg>`;
  const base = fontOptions();
  const scaled = outputWidth ? { ...base, fitTo: { mode: "width" as const, value: outputWidth } } : base;
  const image = await renderAsync(svg, scaled);

  return image.asPng();
}
