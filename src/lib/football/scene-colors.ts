import { MUTED_THEME } from "./constants/team-kits.constant";

const HEX_RADIX = 16;
const CHANNEL_OFFSETS = [1, 3, 5];
const FULL = 255;
const HUE_SPAN = 360;
const SECTOR = 60;
const HSL = { turn: 30, steps: 12, rise: 3, fall: 9, red: 0, green: 8, blue: 4 };
const HUE_OFFSET = { green: 2, blue: 4 };
const WARM = { from: 14, to: 75, cool: 220 };
const RED = { from: 345, to: 14, crimson: 352 };
const GREY = { saturation: 0.2, hue: 222 };
const VIVID = 0.9;
const LUMA = { red: 0.2126, green: 0.7152, blue: 0.0722 };
const GAMMA = { knee: 0.039_28, slope: 12.92, offset: 0.055, power: 2.4 };
const SHADE = { top: 0.055, bottom: 0.112, panel: 0.018, accent: 0.55 };
const SEARCH_STEPS = 24;
const ACCENT_STEP = 0.05;

/** Bảng màu của một cảnh suy ra từ màu chủ đạo. */
export interface ThemeColors {
  /** Nền phía trên. */
  top: string;
  /** Nền phía dưới, sáng và đậm sắc. */
  bottom: string;
  /** Khung chữ. */
  panel: string;
  /** Màu nhấn sáng, đủ tương phản trên nền. */
  accent: string;
}

interface Shade {
  hue: number;
  saturation: number;
}

interface Hsl extends Shade {
  lightness: number;
}

function channels(hex: string): number[] {
  return CHANNEL_OFFSETS.map((at) => Number.parseInt(hex.slice(at, at + 2), HEX_RADIX) / FULL);
}

function hexByte(value: number): string {
  const byte = Math.round(value * FULL);

  return byte.toString(HEX_RADIX).padStart(2, "0");
}

function hexOf(rgb: number[]): string {
  const digits = rgb.map(hexByte);
  const joined = digits.join("");

  return `#${joined}`;
}

function linear(channel: number): number {
  if (channel <= GAMMA.knee) {
    return channel / GAMMA.slope;
  }

  const lifted = (channel + GAMMA.offset) / (1 + GAMMA.offset);

  return lifted ** GAMMA.power;
}

function luminance([red, green, blue]: number[]): number {
  return LUMA.red * linear(red) + LUMA.green * linear(green) + LUMA.blue * linear(blue);
}

function hueOf([red, green, blue]: number[]): number {
  const high = Math.max(red, green, blue);
  const range = high - Math.min(red, green, blue);
  if (range === 0) {
    return 0;
  }

  const fromRed = (green - blue) / range;
  const fromGreen = (blue - red) / range + HUE_OFFSET.green;
  const fromBlue = (red - green) / range + HUE_OFFSET.blue;
  const offsets = new Map([
    [red, fromRed],
    [green, fromGreen],
    [blue, fromBlue],
  ]);
  const sector = offsets.get(high) ?? 0;

  return (sector * SECTOR + HUE_SPAN) % HUE_SPAN;
}

function saturationOf(rgb: number[]): number {
  const high = Math.max(...rgb);
  const low = Math.min(...rgb);
  const middle = high + low - 1;
  const spread = 1 - Math.abs(middle);

  return spread === 0 ? 0 : (high - low) / spread;
}

function fromHsl({ hue, saturation, lightness }: Hsl): number[] {
  const chroma = saturation * Math.min(lightness, 1 - lightness);
  const channel = (shift: number) => {
    const turn = (shift + hue / HSL.turn) % HSL.steps;
    const edge = Math.min(turn - HSL.rise, HSL.fall - turn, 1);
    const wave = Math.max(-1, edge);

    return lightness - chroma * wave;
  };
  const shifts = [HSL.red, HSL.green, HSL.blue];

  return shifts.map(channel);
}

function atLuminance({ shade, target }: { shade: Shade; target: number }): string {
  let low = 0;
  let high = 1;
  for (let step = 0; step < SEARCH_STEPS; step += 1) {
    const lightness = (low + high) / 2;
    const rgb = fromHsl({ ...shade, lightness });
    const tooBright = luminance(rgb) > target;
    [low, high] = tooBright ? [low, lightness] : [lightness, high];
  }

  const found = fromHsl({ ...shade, lightness: low });

  return hexOf(found);
}

function backdrop(rgb: number[]): Shade {
  if (saturationOf(rgb) < GREY.saturation) {
    return { hue: GREY.hue, saturation: VIVID };
  }

  const hue = hueOf(rgb);
  if (hue >= RED.from || hue < RED.to) {
    return { hue: RED.crimson, saturation: VIVID };
  }

  const warm = hue >= WARM.from && hue < WARM.to;

  const shown = warm ? WARM.cool : hue;

  return { hue: shown, saturation: VIVID };
}

function calmShade(rgb: number[]): Shade {
  const hue = hueOf(rgb);
  const saturation = saturationOf(rgb);

  return { hue, saturation };
}

function lifted(rgb: number[]): string {
  let color = rgb;
  while (luminance(color) < SHADE.accent) {
    color = color.map((value) => value + (1 - value) * ACCENT_STEP);
  }

  return hexOf(color);
}

/** Nền đậm sắc và màu nhấn sáng từ màu đội hoặc màu mảng; chữ trắng luôn đọc được, tin buồn giữ màu trầm. */
export function themeColors(theme: string): ThemeColors {
  const rgb = channels(theme);
  const shade = theme === MUTED_THEME ? calmShade(rgb) : backdrop(rgb);
  const top = atLuminance({ shade, target: SHADE.top });
  const bottom = atLuminance({ shade, target: SHADE.bottom });
  const panel = atLuminance({ shade, target: SHADE.panel });
  const accent = lifted(rgb);

  return { top, bottom, panel, accent };
}
