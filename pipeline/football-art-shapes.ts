import { KitPattern } from "@/lib/football/enums/KitPattern.enum";
import type { TeamKit } from "@/lib/football/interfaces/team-kit.interface";
import { rectSvg, type Box } from "./football-scene-draw";

const GOLD = "#ffd23f";
const GOLD_DARK = "#d99a00";
const WOOD = "#b9783f";
const WOOD_DARK = "#7c4a22";
const WHITE = "#ffffff";
const INK = "#10152b";
const GRASS = "#1f8a4c";
const GRASS_LIGHT = "#279a58";
const CROSS_GREEN = "#1faa59";
const SEAT = "#5b6b8c";
const LAMP = "#fff6c9";
const HOUSING = "#31405f";
const SHIRT_PATH = "M30 4 L42 4 Q50 14 58 4 L70 4 L98 20 L88 42 L76 37 L76 96 L24 96 L24 37 L12 42 L2 20 Z";
const SLEEVE_PATHS = ["M30 4 L2 20 L12 42 L24 37 Z", "M70 4 L98 20 L88 42 L76 37 Z"];
const PITCH_STRIPES = 8;
const DESIGN_SIZE = 100;
const PITCH = { margin: 8, circle: 0.14, areaWidth: 0.15, areaHeight: 0.56, areaTop: 0.22 };
const BLOCK = { lip: 0.45, inset: 0.12, top: 0.76 };
const PULSE_EDGE = 6;
const PAGE = { header: 110, radius: 26 };
const HEAD = { length: 44, spread: 0.5 };
const RING = { at: [0.25, 0.75], half: 9, top: 8, width: 18, height: 40, radius: 9 };

interface Point {
  x: number;
  y: number;
}

interface Arrow {
  from: Point;
  to: Point;
  color: string;
  dashed: boolean;
  lift?: number;
}

function fitted({ box, body }: { box: Box; body: string }): string {
  const side = Math.min(box.width, box.height);
  const scale = side / DESIGN_SIZE;
  const left = box.x + (box.width - side) / 2;
  const top = box.y + (box.height - side) / 2;

  return `<g transform="translate(${left} ${top}) scale(${scale})">${body}</g>`;
}

function filled({ paths, color }: { paths: string[]; color: string }): string {
  const shapes = paths.map((outline) => `<path d="${outline}" fill="${color}"/>`);

  return shapes.join("");
}

function kitFill({ primary, secondary, pattern }: TeamKit): string {
  const cloth = `<rect width="100" height="100" fill="${primary}"/>`;
  if (pattern === KitPattern.STRIPES) {
    const stripes = [30, 46, 62].map((x) => `<rect x="${x}" y="0" width="8" height="100" fill="${secondary}"/>`);

    const striped = `${cloth}${stripes.join("")}`;

    return striped;
  }

  const sleeves = pattern === KitPattern.SLEEVES ? filled({ paths: SLEEVE_PATHS, color: secondary }) : "";

  return `${cloth}${sleeves}`;
}

/** Áo đấu theo màu đội, không logo, không nhà tài trợ. */
export function shirtSvg({ box, kit }: { box: Box; kit: TeamKit }): string {
  const id = `ao-${Math.round(box.x)}-${Math.round(box.y)}-${Math.round(box.width)}`;
  const clip = `<clipPath id="${id}"><path d="${SHIRT_PATH}"/></clipPath>`;
  const cloth = `<g clip-path="url(#${id})">${kitFill(kit)}</g>`;
  const outline = `<path d="${SHIRT_PATH}" fill="none" stroke="${WHITE}" stroke-width="1.6" stroke-linejoin="round"/>`;
  const collar = `<path d="M42 4 Q50 14 58 4" fill="none" stroke="${kit.secondary}" stroke-width="3"/>`;
  const body = `${clip}${cloth}${outline}${collar}`;

  return fitted({ box, body });
}

/** Quả bóng. */
export function ballSvg(box: Box): string {
  const patches = [
    "M50 34 L64 45 L59 62 L41 62 L36 45 Z",
    "M50 4 L60 12 L50 19 L40 12 Z",
    "M94 40 L88 54 L80 45 L84 33 Z",
    "M6 40 L16 33 L20 45 L12 54 Z",
    "M26 88 L30 76 L42 80 L40 93 Z",
    "M74 88 L60 93 L58 80 L70 76 Z",
  ];
  const seams = "M50 34 L50 19 M64 45 L80 45 M59 62 L70 76 M41 62 L30 76 M36 45 L20 45";
  const dark = filled({ paths: patches, color: INK });
  const body = `<circle cx="50" cy="50" r="47" fill="${WHITE}"/><path d="${seams}" stroke="${INK}" stroke-width="2.4" fill="none"/>${dark}`;

  return fitted({ box, body });
}

/** Cúp. */
export function cupSvg(box: Box): string {
  const arms = `<path d="M28 16 C6 16 8 46 34 48 M72 16 C94 16 92 46 66 48" fill="none" stroke="${GOLD_DARK}" stroke-width="6"/>`;
  const bowl = `<path d="M26 8 H74 V34 C74 52 62 62 50 62 C38 62 26 52 26 34 Z" fill="${GOLD}"/>`;
  const stem = `<path d="M45 60 H55 V76 H45 Z M32 76 H68 V84 H32 Z" fill="${GOLD_DARK}"/><rect x="26" y="84" width="48" height="12" rx="2" fill="${GOLD}"/>`;
  const shine = `<path d="M34 14 V34 C34 42 38 48 43 52" stroke="${WHITE}" stroke-width="4" fill="none" opacity="0.7" stroke-linecap="round"/>`;
  const body = `${arms}${bowl}${stem}${shine}`;

  return fitted({ box, body });
}

/** Tia sáng nhỏ. */
export function sparkSvg(box: Box): string {
  const body = `<path d="M50 0 L60 40 L100 50 L60 60 L50 100 L40 60 L0 50 L40 40 Z" fill="${WHITE}"/>`;

  return fitted({ box, body });
}

function turf({ box, at }: { box: Box; at: number }): string {
  const { x, y, width, height } = box;
  const stripeWidth = width / PITCH_STRIPES;
  const band = { x: x + at * stripeWidth, y, width: stripeWidth, height };
  const fill = at % 2 === 0 ? GRASS : GRASS_LIGHT;

  return rectSvg({ box: band, fill });
}

/** Sân bóng nhìn từ trên. */
export function pitchSvg(box: Box): string {
  const { x, y, width, height } = box;
  const stripes = Array.from(Array(PITCH_STRIPES).keys(), (at) => turf({ box, at }));
  const margins = PITCH.margin + PITCH.margin;
  const inner = { x: x + PITCH.margin, y: y + PITCH.margin, width: width - margins, height: height - margins };
  const middle = x + width / 2;
  const centre = y + height / 2;
  const radius = height * PITCH.circle;
  const areaWidth = width * PITCH.areaWidth;
  const areaHeight = height * PITCH.areaHeight;
  const areaTop = y + height * PITCH.areaTop;
  const farArea = inner.x + inner.width - areaWidth;
  const bottom = inner.y + inner.height;
  const line = `fill="none" stroke="${WHITE}" stroke-width="5" opacity="0.9"`;
  const border = `<rect x="${inner.x}" y="${inner.y}" width="${inner.width}" height="${inner.height}" ${line}/>`;
  const halfway = `<path d="M${middle} ${inner.y} V${bottom}" ${line}/><circle cx="${middle}" cy="${centre}" r="${radius}" ${line}/>`;
  const near = `<rect x="${inner.x}" y="${areaTop}" width="${areaWidth}" height="${areaHeight}" ${line}/>`;
  const far = `<rect x="${farArea}" y="${areaTop}" width="${areaWidth}" height="${areaHeight}" ${line}/>`;

  const field = `${stripes.join("")}${border}${halfway}${near}${far}`;

  return field;
}

/** Đầu và cán búa, tâm xoay ở giữa khung. */
export function gavelSvg(box: Box): string {
  const shaft = `<rect x="46" y="46" width="52" height="9" rx="4" fill="${WOOD}"/>`;
  const head = `<rect x="22" y="28" width="30" height="45" rx="6" fill="${WOOD_DARK}"/>`;
  const rings = `<rect x="22" y="34" width="30" height="6" fill="${GOLD}"/><rect x="22" y="61" width="30" height="6" fill="${GOLD}"/>`;
  const body = `${shaft}${head}${rings}`;

  return fitted({ box, body });
}

/** Đế gõ búa. */
export function gavelBlockSvg({ x, y, width, height }: Box): string {
  const lip = height * BLOCK.lip;
  const top = { x: x + width * BLOCK.inset, y, width: width * BLOCK.top, height: lip };
  const base = { x, y: y + lip, width, height: height - lip };
  const upper = rectSvg({ box: top, fill: WOOD, radius: 8 });
  const lower = rectSvg({ box: base, fill: WOOD_DARK, radius: 8 });

  return `${upper}${lower}`;
}

function seatSvg(x: number): string {
  const left = x - 2;

  return `<path d="M${x} 56 h10 v18 h-10 Z M${left} 74 h14 v6 h-14 Z" fill="${SEAT}"/>`;
}

/** Ghế huấn luyện viên dưới mái che, ghế giữa sáng màu. */
export function benchSvg(box: Box): string {
  const roof = `<path d="M2 34 Q50 2 98 34 L94 40 Q50 12 6 40 Z" fill="${WHITE}" opacity="0.85"/><path d="M8 36 V90 M92 36 V90" stroke="${WHITE}" stroke-width="3"/>`;
  const seats = [16, 33, 59, 76].map(seatSvg);
  const coach = `<path d="M43 44 h14 v30 h-14 Z M39 72 h22 v9 h-22 Z" fill="${GOLD}"/><path d="M42 81 V92 M58 81 V92" stroke="${GOLD}" stroke-width="3"/>`;
  const ground = `<rect x="2" y="90" width="96" height="4" fill="${GRASS_LIGHT}"/>`;
  const body = `${roof}${seats.join("")}${coach}${ground}`;

  return fitted({ box, body });
}

/** Túi y tế. */
export function medicalSvg(box: Box): string {
  const grip = `<path d="M36 26 V16 Q36 10 42 10 H58 Q64 10 64 16 V26" fill="none" stroke="${WHITE}" stroke-width="6"/>`;
  const bag = `<rect x="6" y="24" width="88" height="66" rx="12" fill="${WHITE}"/>`;
  const cross = `<path d="M42 38 H58 V50 H70 V66 H58 V78 H42 V66 H30 V50 H42 Z" fill="${CROSS_GREEN}"/>`;
  const body = `${grip}${bag}${cross}`;

  return fitted({ box, body });
}

/** Đường nhịp tim trong một đoạn ngang. */
export function pulseSvg({ box, color }: { box: Box; color: string }): string {
  const { x, y, width, height } = box;
  const middle = y + height / 2;
  const top = y + PULSE_EDGE;
  const bottom = y + height - PULSE_EDGE;
  const [start, rise, peak, dip, rest, end] = [0, 0.3, 0.42, 0.56, 0.68, 1].map((ratio) => x + width * ratio);
  const outline = `M${start} ${middle} H${rise} L${peak} ${top} L${dip} ${bottom} L${rest} ${middle} H${end}`;

  return `<path d="${outline}" fill="none" stroke="${color}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>`;
}

/** Tờ lịch trống có gáy màu. */
export function calendarSvg({ box, color }: { box: Box; color: string }): string {
  const { x, y, width } = box;
  const right = x + width;
  const seam = y + PAGE.header;
  const corner = y + PAGE.radius;
  const inLeft = x + PAGE.radius;
  const inRight = right - PAGE.radius;
  const page = rectSvg({ box, fill: WHITE, radius: PAGE.radius });
  const header = `<path d="M${x} ${corner} Q${x} ${y} ${inLeft} ${y} H${inRight} Q${right} ${y} ${right} ${corner} V${seam} H${x} Z" fill="${color}"/>`;
  const rings = RING.at.map((ratio) => ringSvg({ box, ratio }));
  const sheet = `${page}${header}${rings.join("")}`;

  return sheet;
}

function ringSvg({ box, ratio }: { box: Box; ratio: number }): string {
  const { x, y, width } = box;
  const ring = { x: x + width * ratio - RING.half, y: y + RING.top, width: RING.width, height: RING.height };

  return rectSvg({ box: ring, fill: WHITE, radius: RING.radius });
}

/** Cột đèn sân. */
export function floodlightSvg(box: Box): string {
  const pole = `<path d="M50 30 L40 98 M50 30 L60 98 M44 70 L57 60 M43 86 L58 76" stroke="${WHITE}" stroke-width="3" fill="none" opacity="0.8"/>`;
  const head = `<rect x="20" y="4" width="60" height="28" rx="4" fill="${HOUSING}"/>`;
  const body = `${pole}${head}`;

  return fitted({ box, body });
}

function bulbColumn(x: number): string {
  const bulbs = [11, 25].map((y) => `<circle cx="${x}" cy="${y}" r="5" fill="${LAMP}"/>`);

  return bulbs.join("");
}

/** Dàn đèn sáng của một cột. */
export function lampSvg(box: Box): string {
  const bulbs = [28, 44, 60, 72].map(bulbColumn);
  const glow = `<ellipse cx="50" cy="18" rx="44" ry="18" fill="${LAMP}" opacity="0.25"/>`;
  const body = `${glow}${bulbs.join("")}`;

  return fitted({ box, body });
}

function wing({ to, angle }: { to: Point; angle: number }): string {
  const x = to.x - HEAD.length * Math.cos(angle);
  const y = to.y - HEAD.length * Math.sin(angle);

  return `${x} ${y}`;
}

/** Mũi tên cong từ điểm này sang điểm kia; nét đứt khi chưa chắc. */
export function arrowSvg({ from, to, color, dashed, lift = 0 }: Arrow): string {
  const control = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - lift };
  const angle = Math.atan2(to.y - control.y, to.x - control.x);
  const left = wing({ to, angle: angle + HEAD.spread });
  const right = wing({ to, angle: angle - HEAD.spread });
  const dash = dashed ? ` stroke-dasharray="30 24"` : "";
  const shaft = `<path d="M${from.x} ${from.y} Q${control.x} ${control.y} ${to.x} ${to.y}" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round"${dash}/>`;
  const head = `<path d="M${left} L${to.x} ${to.y} L${right}" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>`;

  return `${shaft}${head}`;
}
