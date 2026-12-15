import { Resvg, renderAsync } from "@resvg/resvg-js";
import { BLAST_FONT } from "./thumb-blast";

/** Bảng màu từng dòng trên đường viền tối, đủ tương phản với nền ảnh sáng. */
const INK = ["#fff256", "#ffffff", "#ff8567"] as const;
/** Khung chữ an toàn trên nửa phải ảnh 1280×720. */
const TYPE = { frameWidth: 1280, frameHeight: 720, fontFamily: "Anton", strokeColor: "#171019", centerX: 914, centerY: 376, width: 670, maxHeight: 540, rowGap: 16, sampleSize: 100, strokeRatio: 0.092 };

/** Vùng tên kênh phía trên caption, nằm ngoài phần khuôn mặt. */
const CHANNEL_LABEL = { centerX: 914, centerY: 58, width: 600, height: 52, stroke: 4 };

/** Escape ký tự điều khiển XML trước khi đo và vẽ chữ. */
function escapedLettering(line: string): string {
  const escaped = line.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

  return escaped;
}

/** Cùng font cho phép đo glyph và bước raster. */
const FONT_OPTIONS = { font: { fontFiles: [BLAST_FONT], loadSystemFonts: false } };

/** Đo chữ và dấu của từng dòng ở cùng cỡ mẫu trước khi đặt vào phần ảnh dành cho chữ. */
function measureLettering(line: string) {
  const text = escapedLettering(line);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TYPE.frameWidth}" height="${TYPE.frameHeight}"><text x="0" y="${TYPE.sampleSize}" font-family="${TYPE.fontFamily}" font-size="${TYPE.sampleSize}">${text}</text></svg>`;
  const bounds = new Resvg(svg, FONT_OPTIONS).getBBox();
  const hasVisibleGlyphs = bounds && bounds.width > 0 && bounds.height > 0;
  if (!hasVisibleGlyphs) {
    throw new Error("Không đo được nét chữ thumbnail.");
  }

  return { text, bounds };
}

/** Mỗi dòng được phóng theo bề ngang thực của nét chữ, có chừa cả dấu và viền trong hàng. */
export function lifeThumbnailOverlaySvg(lines: readonly string[], channelName?: string): string {
  const rowHeight = TYPE.maxHeight / lines.length;
  const top = TYPE.centerY - TYPE.maxHeight / 2;
  const stroke = TYPE.sampleSize * TYPE.strokeRatio;
  const lettering = lines.map(measureLettering);
  const rowSvg = ({ text, bounds }: typeof lettering[number], index: number) => {
    const horizontal = TYPE.width / (bounds.width + stroke);
    const vertical = (rowHeight - TYPE.rowGap) / (bounds.height + stroke);
    const scale = Math.min(horizontal, vertical);
    const left = TYPE.centerX - (bounds.width / 2 + bounds.x) * scale;
    const y = top + index * rowHeight + rowHeight / 2 - (bounds.y + bounds.height / 2 - TYPE.sampleSize) * scale;
    const row = `<text transform="translate(${left} ${y}) scale(${scale})" fill="${INK[index]}" stroke="${TYPE.strokeColor}" stroke-width="${stroke}" stroke-linejoin="round" paint-order="stroke">${text}</text>`;

    return row;
  };
  const layers = lettering.map(rowSvg).join("");
  const channelLabel = channelName?.trim() ? channelNameSvg(channelName.trim()) : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TYPE.frameWidth}" height="${TYPE.frameHeight}"><g font-family="${TYPE.fontFamily}" font-size="${TYPE.sampleSize}">${channelLabel}${layers}</g></svg>`;

  return svg;
}

/** Co chữ theo cả hai chiều để dấu tiếng Việt luôn nằm trong vùng tên kênh. */
function channelNameSvg(name: string): string {
  const { text, bounds } = measureLettering(name);
  const widthScale = CHANNEL_LABEL.width / (bounds.width + CHANNEL_LABEL.stroke);
  const heightScale = CHANNEL_LABEL.height / (bounds.height + CHANNEL_LABEL.stroke);
  const scale = Math.min(widthScale, heightScale);
  const x = CHANNEL_LABEL.centerX - (bounds.x + bounds.width / 2) * scale;
  const y = CHANNEL_LABEL.centerY - (bounds.y + bounds.height / 2 - TYPE.sampleSize) * scale;

  return `<text transform="translate(${x} ${y}) scale(${scale})" fill="#ffffff" stroke="${TYPE.strokeColor}" stroke-width="${CHANNEL_LABEL.stroke}" paint-order="stroke">${text}</text>`;
}

/** Raster hóa chữ bằng font đóng gói, dùng được cả trên bản ffmpeg không có drawtext. */
export async function renderLifeThumbnailLettering(lines: readonly string[], channelName?: string): Promise<Buffer> {
  const svg = lifeThumbnailOverlaySvg(lines, channelName);
  const raster = await renderAsync(svg, FONT_OPTIONS);

  return raster.asPng();
}
