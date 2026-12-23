import { SCENE_COLORS } from "@/lib/football/constants/scene-style.constant";
import { SceneMotionType } from "@/lib/football/enums/SceneMotionType.enum";
import type { SceneRank } from "@/lib/football/scene-facts";
import { inside, jersey, label, type ArtFrame } from "./football-art-frame";
import { arrowSvg, calendarSvg } from "./football-art-shapes";
import { composeLayer, rectSvg, type Box, type SceneLayer } from "./football-scene-draw";

const OWNER = { share: 0.38, top: 0.04, slide: 600 };
const COUNT = { steps: 7, start: 0.5, every: 0.13, overlap: 0.001 };
const FIGURE = { size: 300, top: 10, bottom: 160, ruleWidth: 440, ruleTop: 136, ruleHeight: 14, unitTop: 116, unitHeight: 114, unitSize: 72 };
const SHEET = { height: 560, ratio: 0.95, margin: 20, monthTop: 14, monthHeight: 94, dayTop: 114, dayTrim: 196, yearTop: 80, yearHeight: 72 };
const SHEET_TYPE = { month: 62, day: 260, year: 46 };
const RANKS = { oldTop: 0.25, oldHeight: 0.55, oldWidth: 0.3, newLeft: 0.62, newWidth: 0.38, laneWidth: 0.32, footer: 100 };
const RANK_ARROW = { low: 60, high: 70, start: 30, end: 40, climb: 160 };
const RANK_TYPE = { old: 170, current: 280, caption: 52, captionTop: 92, captionHeight: 90 };
const QUOTE = { mark: 260, markSize: 170, left: 80, top: 80, trim: 160, bottom: 140, size: 150, lines: 3, rule: 360, ruleTop: 40, ruleHeight: 12 };
const CLEAN_NUMBER = /^(\D*)(\d+)(?:([.,])(\d+))?$/u;
const RANK_CAPTION = "thứ hạng";

interface Counting {
  box: Box;
  figure: string;
  size: number;
  color: string;
}

function counted({ figure, step }: { figure: string; step: number }): string {
  const parts = CLEAN_NUMBER.exec(figure);
  if (!parts) {
    return figure;
  }

  const [, prefix, whole, separator, decimals = ""] = parts;
  const target = Number(`${whole}.${decimals}`);
  const reached = ((target * step) / COUNT.steps).toFixed(decimals.length);
  const shown = separator ? reached.replace(".", separator) : reached;

  return `${prefix}${shown}`;
}

function countStep({ box, figure, size, color, at, steps }: Counting & { at: number; steps: number }): SceneLayer {
  const last = at === steps - 1;
  const step = at + 1;
  const text = last ? figure : counted({ figure, step });
  const start = COUNT.start + at * COUNT.every;
  const until = last ? undefined : start + COUNT.every - COUNT.overlap;
  const digits = label({ box, text, size, color });

  return composeLayer({ box, at: start, until, blocks: [digits] });
}

function countingLayers(counting: Counting): SceneLayer[] {
  const animated = CLEAN_NUMBER.test(counting.figure);
  const steps = animated ? COUNT.steps : 1;

  return Array.from(Array(steps).keys(), (at) => countStep({ ...counting, at, steps }));
}

interface Owned {
  frame: ArtFrame;
  draw: (frame: ArtFrame) => SceneLayer[];
}

function withOwner({ frame, draw }: Owned): SceneLayer[] {
  const { art, box } = frame;
  const [team] = art.teams;
  if (!team) {
    return draw(frame);
  }

  const shirtWidth = box.width * OWNER.share;
  const top = box.height * OWNER.top;
  const slot = inside({ box, left: 0, top, width: shirtWidth, height: box.height - top });
  const shirt = jersey({ team, box: slot, at: 0.1, rise: 0, slide: -OWNER.slide });
  const rest = inside({ box, left: shirtWidth, top: 0, width: box.width - shirtWidth, height: box.height });
  const drawn = draw({ ...frame, box: rest });

  return [...shirt, ...drawn];
}

/** Số lớn chạy dần kèm đơn vị, có áo của đội sở hữu khi câu nêu rõ. */
export function figureCount(frame: ArtFrame): SceneLayer[] {
  return withOwner({ frame, draw: countedFigure });
}

function countedFigure({ art, box, accent }: ArtFrame): SceneLayer[] {
  const { figure } = art;
  if (!figure) {
    return [];
  }

  const figureBox = inside({ box, left: 0, top: FIGURE.top, width: box.width, height: box.height - FIGURE.bottom });
  const ruleLeft = (box.width - FIGURE.ruleWidth) / 2;
  const rule = inside({ box, left: ruleLeft, top: box.height - FIGURE.ruleTop, width: FIGURE.ruleWidth, height: FIGURE.ruleHeight });
  const unitBox = inside({ box, left: 0, top: box.height - FIGURE.unitTop, width: box.width, height: FIGURE.unitHeight });
  const motion = { type: SceneMotionType.SLIDE, dx: -FIGURE.ruleWidth, seconds: 1.4 };
  const stroke = rectSvg({ box: rule, fill: accent, radius: 7 });
  const growing = composeLayer({ box: rule, at: 0.4, motion, shapes: stroke });
  const unitText = label({ box: unitBox, text: figure.unit, size: FIGURE.unitSize, color: accent });
  const unit = composeLayer({ box: unitBox, at: 0.6, blocks: [unitText] });
  const digits = countingLayers({ box: figureBox, figure: figure.value, size: FIGURE.size, color: SCENE_COLORS.text });

  return [...digits, growing, unit];
}

/** Tờ lịch của ngày được đọc, tờ trước bị xé rơi. */
export function calendar({ art, box, accent }: ArtFrame): SceneLayer[] {
  const { date } = art;
  if (!date) {
    return [];
  }

  const height = Math.min(box.height, SHEET.height);
  const width = height * SHEET.ratio;
  const pageLeft = (box.width - width) / 2;
  const page = inside({ box, left: pageLeft, top: box.height - height, width, height });
  const inner = width - SHEET.margin - SHEET.margin;
  const monthBox = inside({ box: page, left: SHEET.margin, top: SHEET.monthTop, width: inner, height: SHEET.monthHeight });
  const dayBox = inside({ box: page, left: SHEET.margin, top: SHEET.dayTop, width: inner, height: height - SHEET.dayTrim });
  const yearBox = inside({ box: page, left: SHEET.margin, top: height - SHEET.yearTop, width: inner, height: SHEET.yearHeight });
  const month = label({ box: monthBox, text: `THÁNG ${date.month}`, size: SHEET_TYPE.month, color: SCENE_COLORS.ink });
  const day = label({ box: dayBox, text: String(date.day), size: SHEET_TYPE.day, color: SCENE_COLORS.ink });
  const year = date.year ? [label({ box: yearBox, text: String(date.year), size: SHEET_TYPE.year, color: SCENE_COLORS.ink })] : [];
  const paper = calendarSvg({ box: page, color: accent });
  const sheet = composeLayer({ box: page, at: 0.1, shapes: paper, blocks: [month, day, ...year] });
  const torn = { type: SceneMotionType.TEAR, dx: 340, dy: 260, amount: 0.7, seconds: 0.9 };
  const old = composeLayer({ box: page, at: 0.7, until: 1.6, motion: torn, shapes: paper });

  return [sheet, old];
}

function rankArrow({ lane, rank, accent }: { lane: Box; rank: SceneRank; accent: string }): SceneLayer {
  const climbing = rank.to < rank.from;
  const low = lane.y + lane.height - RANK_ARROW.low;
  const high = lane.y + RANK_ARROW.high;
  const from = { x: lane.x + RANK_ARROW.start, y: climbing ? low : high };
  const to = { x: lane.x + lane.width - RANK_ARROW.end, y: climbing ? high : low };
  const dy = climbing ? RANK_ARROW.climb : -RANK_ARROW.climb;
  const motion = { type: SceneMotionType.SLIDE, dy, seconds: 1 };
  const shapes = arrowSvg({ from, to, color: accent, dashed: false });

  return composeLayer({ box: lane, at: 0.6, motion, shapes });
}

function rankMove({ box, accent, rank }: ArtFrame & { rank: SceneRank }): SceneLayer[] {
  const tall = box.height - RANKS.footer;
  const oldBox = inside({ box, left: 0, top: box.height * RANKS.oldTop, width: box.width * RANKS.oldWidth, height: box.height * RANKS.oldHeight });
  const newBox = inside({ box, left: box.width * RANKS.newLeft, top: 0, width: box.width * RANKS.newWidth, height: tall });
  const lane = inside({ box, left: box.width * RANKS.oldWidth, top: 0, width: box.width * RANKS.laneWidth, height: tall });
  const captionBox = inside({ box, left: 0, top: box.height - RANK_TYPE.captionTop, width: box.width, height: RANK_TYPE.captionHeight });
  const oldText = label({ box: oldBox, text: String(rank.from), size: RANK_TYPE.old, color: SCENE_COLORS.muted });
  const before = composeLayer({ box: oldBox, at: 0.2, blocks: [oldText] });
  const arrow = rankArrow({ lane, rank, accent });
  const captionText = label({ box: captionBox, text: RANK_CAPTION, size: RANK_TYPE.caption, color: accent });
  const caption = composeLayer({ box: captionBox, at: 0.8, blocks: [captionText] });
  const newRank = String(rank.to);
  const after = countingLayers({ box: newBox, figure: newRank, size: RANK_TYPE.current, color: SCENE_COLORS.text });

  return [before, arrow, ...after, caption];
}

/** Đổi thứ hạng khi lời đọc nêu cả hạng cũ và mới; không có số thì không vẽ gì. */
export function ranking(frame: ArtFrame): SceneLayer[] {
  return withOwner({ frame, draw: rankedFigure });
}

function rankedFigure(frame: ArtFrame): SceneLayer[] {
  const { rank } = frame.art;

  return rank ? rankMove({ ...frame, rank }) : [];
}

/** Câu trích ngắn giữa dấu ngoặc lớn. */
export function quoted({ art, box, accent }: ArtFrame): SceneLayer[] {
  const { quote } = art;
  if (!quote) {
    return [];
  }

  const markBox = inside({ box, left: 0, top: 0, width: QUOTE.mark, height: QUOTE.mark });
  const textBox = inside({ box, left: QUOTE.left, top: QUOTE.top, width: box.width - QUOTE.trim, height: box.height - QUOTE.bottom });
  const ruleLeft = (box.width - QUOTE.rule) / 2;
  const rule = inside({ box, left: ruleLeft, top: box.height - QUOTE.ruleTop, width: QUOTE.rule, height: QUOTE.ruleHeight });
  const mark = label({ box: markBox, text: "“", size: QUOTE.markSize, color: accent });
  const words = label({ box: textBox, text: quote, size: QUOTE.size, maxLines: QUOTE.lines });
  const motion = { type: SceneMotionType.SLIDE, dy: 70, seconds: 0.9 };
  const stroke = rectSvg({ box: rule, fill: accent, radius: 6 });
  const opening = composeLayer({ box: markBox, at: 0.1, blocks: [mark] });
  const spoken = composeLayer({ box: textBox, at: 0.4, motion, blocks: [words] });
  const closing = composeLayer({ box: rule, at: 1.1, shapes: stroke });

  return [opening, spoken, closing];
}
