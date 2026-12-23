const DEEP = "#070b16";
const WHITE = "#ffffff";
const HEX_RADIX = 16;
const CHANNEL_OFFSETS = [1, 3, 5];
const TOP_SHADE = 0.68;
const BOTTOM_SHADE = 0.42;
const BRIGHT_SHADE = 0.45;
const BRIGHT_LEVEL = 320;
const PANEL_SHADE = 0.82;
const ACCENT_LIFT = 0.55;

/** Bảng màu của một cảnh suy ra từ màu chủ đạo. */
export interface ThemeColors {
  /** Nền phía trên, tối. */
  top: string;
  /** Nền phía dưới. */
  bottom: string;
  /** Khung chữ. */
  panel: string;
  /** Màu nhấn sáng, đủ tương phản trên nền tối. */
  accent: string;
}

function channels(hex: string): number[] {
  return CHANNEL_OFFSETS.map((at) => Number.parseInt(hex.slice(at, at + 2), HEX_RADIX));
}

function hexOf({ value, target, ratio }: { value: number; target: number; ratio: number }): string {
  const moved = value + (target - value) * ratio;
  const rounded = Math.round(moved);
  const digits = rounded.toString(HEX_RADIX).padStart(2, "0");

  return digits;
}

function mix({ color, into, ratio }: { color: string; into: string; ratio: number }): string {
  const target = channels(into);
  const blended = channels(color).map((value, at) => hexOf({ value, target: target[at], ratio }));
  const digits = blended.join("");
  const hex = `#${digits}`;

  return hex;
}

/** Nền tối và màu nhấn sáng từ màu đội hoặc màu mảng, để chữ trắng luôn đọc được. */
export function themeColors(theme: string): ThemeColors {
  const brightness = channels(theme).reduce((sum, value) => sum + value, 0);
  const calmed = mix({ color: theme, into: DEEP, ratio: BRIGHT_SHADE });
  const base = brightness > BRIGHT_LEVEL ? calmed : theme;
  const top = mix({ color: base, into: DEEP, ratio: TOP_SHADE });
  const bottom = mix({ color: base, into: DEEP, ratio: BOTTOM_SHADE });
  const panel = mix({ color: base, into: DEEP, ratio: PANEL_SHADE });
  const accent = mix({ color: theme, into: WHITE, ratio: ACCENT_LIFT });

  return { top, bottom, panel, accent };
}
