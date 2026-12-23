import { FONT_BODY } from "@/lib/football/constants/scene-style.constant";
import { TEAM_KITS, UNKNOWN_KIT } from "@/lib/football/constants/team-kits.constant";
import { FootballSceneKind } from "@/lib/football/enums/FootballSceneKind.enum";
import { SceneMotionType } from "@/lib/football/enums/SceneMotionType.enum";
import type { SceneArt } from "@/lib/football/scene-art-choice";
import { calendar, figureCount, quoted, ranking } from "./football-art-data";
import { inside, jersey, label, type ArtFrame } from "./football-art-frame";
import {
  arrowSvg,
  ballSvg,
  benchSvg,
  cupSvg,
  floodlightSvg,
  gavelBlockSvg,
  gavelSvg,
  lampSvg,
  medicalSvg,
  pitchSvg,
  pulseSvg,
  shirtSvg,
  sparkSvg,
} from "./football-art-shapes";
import { composeLayer, rectSvg, type Box, type SceneLayer } from "./football-scene-draw";

const ROW = { margin: 0.06, width: 0.88, first: 0.2, stagger: 0.35 };
const FLIGHT = { size: 0.42, half: 0.5, top: 0.04, drop: 0.22, lift: 0.12 };
const MOVE = { slot: 0.34, under: 60, floor: 10, inset: 0.8, lane: 0.62, baseline: 40, start: 20, end: 30, bend: 0.6 };
const FIELD = { ratio: 1.6, shirtRoom: 640, ball: 56, noteWidth: 210, noteHeight: 50, noteRight: 220, noteBottom: 58, noteSize: 24 };
const SIDE = { width: 310, fromBottom: 400, height: 390, at: 0.5, stagger: 0.3, rise: 60 };
const CUP = { share: 0.55, spark: 64, glint: 0.9 };
const DUGOUT = { share: 0.62, shift: 90 };
const HAMMER = { share: 0.6, head: 0.14, above: 40, blockShare: 0.56, blockTop: 96, blockHeight: 86, floorSpread: 80, floorHeight: 8 };
const COMPANION = { left: 260, top: 330, width: 250, height: 320 };
const PULSE = { pieces: 4, first: 0.8, stagger: 0.45, fromBottom: 120, height: 110 };
const BAG = { share: 0.45, under: 130 };
const BALL = { share: 0.6, under: 60, shadowTop: 30, shadowHeight: 16 };
const TOWER = { share: 0.42, first: 0.6, stagger: 0.6, line: 14 };
const PITCH_ROUTE = [
  [0.12, 0.5],
  [0.3, 0.2],
  [0.45, 0.66],
  [0.62, 0.3],
  [0.78, 0.62],
  [0.9, 0.48],
];
const SPARKS = [
  { across: 0, offset: -70, top: 40, at: 1.1 },
  { across: 1, offset: 10, top: 90, at: 1.8 },
  { across: 0, offset: -30, top: 200, at: 2.5 },
  { across: 1, offset: -40, top: 0, at: 3.2 },
  { across: 1, offset: 30, top: 230, at: 3.9 },
];
const PITCH_DISCLAIMER = "hình minh hoạ";

interface Route {
  box: Box;
  slot: number;
  art: SceneArt;
}

interface Seat {
  team: string;
  box: Box;
  at: number;
}

function rowShirt({ team, box, at, count }: Seat & { count: number }): SceneLayer[] {
  const share = box.width / count;
  const width = Math.min(share, box.height);
  const spare = box.width - width * count;
  const left = spare / 2 + at * width + width * ROW.margin;
  const slot = inside({ box, left, top: 0, width: width * ROW.width, height: box.height });
  const shownAt = ROW.first + at * ROW.stagger;

  return jersey({ team, box: slot, at: shownAt });
}

function shirts({ art, box }: ArtFrame): SceneLayer[] {
  const count = art.teams.length;

  return art.teams.flatMap((team, at) => rowShirt({ team, box, at, count }));
}

function flyingShirt({ box, slot, art }: Route): SceneLayer[] {
  const known = art.from && art.to;
  const kit = known ? TEAM_KITS[known] : UNKNOWN_KIT;
  const size = Math.round(slot * FLIGHT.size);
  const startX = art.from ? slot * FLIGHT.half : size / 2;
  const endX = art.to ? box.width - slot - size : box.width - size / 2;
  const landingTop = box.height * FLIGHT.top;
  const landingLeft = endX - size / 2;
  const landing = inside({ box, left: landingLeft, top: landingTop, width: size, height: size });
  const dx = Math.round(startX - endX);
  const dy = Math.round(box.height * FLIGHT.drop);
  const amount = Math.round(box.height * FLIGHT.lift);
  const motion = { type: SceneMotionType.ARC, dx, dy, amount, seconds: 1.8 };
  const shapes = shirtSvg({ box: landing, kit });

  return [composeLayer({ box: landing, at: 0.7, motion, shapes })];
}

function flightPath({ box, slot, art, accent }: Route & { accent: string }): SceneLayer {
  const edge = slot * MOVE.inset;
  const width = box.width - edge - edge;
  const height = box.height * MOVE.lane;
  const lane = inside({ box, left: edge, top: 0, width, height });
  const baseline = lane.y + lane.height - MOVE.baseline;
  const from = { x: lane.x + MOVE.start, y: baseline };
  const to = { x: lane.x + lane.width - MOVE.end, y: baseline };
  const lift = lane.height * MOVE.bend;
  const shapes = arrowSvg({ from, to, color: accent, dashed: art.dashed, lift });
  const motion = { type: SceneMotionType.SLIDE, dx: -MOVE.under, seconds: 0.9 };

  return composeLayer({ box: lane, at: 0.5, motion, shapes });
}

function transfer({ art, box, accent }: ArtFrame): SceneLayer[] {
  const slot = Math.min(box.width * MOVE.slot, box.height - MOVE.under);
  const top = box.height - slot - MOVE.floor;
  const leftSlot = inside({ box, left: 0, top, width: slot, height: slot });
  const rightSlot = inside({ box, left: box.width - slot, top, width: slot, height: slot });
  const departed = art.from ? jersey({ team: art.from, box: leftSlot, at: 0.1 }) : [];
  const arrived = art.to ? jersey({ team: art.to, box: rightSlot, at: 0.3 }) : [];
  const arrow = flightPath({ box, slot, art, accent });
  const flying = flyingShirt({ box, slot, art });

  return [...departed, ...arrived, arrow, ...flying];
}

function cornerShirt({ team, box, at }: Seat): SceneLayer[] {
  const left = at === 0 ? 0 : box.width - SIDE.width;
  const slot = inside({ box, left, top: box.height - SIDE.fromBottom, width: SIDE.width, height: SIDE.height });
  const shownAt = SIDE.at + at * SIDE.stagger;

  return jersey({ team, box: slot, at: shownAt, rise: SIDE.rise });
}

function routePoint({ field, ratio }: { field: Box; ratio: number[] }): { x: number; y: number } {
  const [across, down] = ratio;
  const half = FIELD.ball / 2;
  const left = field.width * across - half;
  const top = field.height * down - half;

  return { x: Math.round(left), y: Math.round(top) };
}

function disclaimer(field: Box): SceneLayer {
  const x = field.x + field.width - FIELD.noteRight;
  const y = field.y + field.height - FIELD.noteBottom;
  const caption = { x, y, width: FIELD.noteWidth, height: FIELD.noteHeight };
  const note = label({ box: caption, text: PITCH_DISCLAIMER, size: FIELD.noteSize, family: FONT_BODY });

  return composeLayer({ box: caption, at: 0.3, blocks: [note] });
}

function pitch({ art, box }: ArtFrame): SceneLayer[] {
  const sideRoom = art.teams.length ? FIELD.shirtRoom : 0;
  const width = Math.min(box.width - sideRoom, box.height * FIELD.ratio);
  const height = width / FIELD.ratio;
  const fieldLeft = (box.width - width) / 2;
  const fieldTop = (box.height - height) / 2;
  const field = inside({ box, left: fieldLeft, top: fieldTop, width, height });
  const ball = { x: field.x, y: field.y, width: FIELD.ball, height: FIELD.ball };
  const points = PITCH_ROUTE.map((ratio) => routePoint({ field, ratio }));
  const motion = { type: SceneMotionType.PATH, points, seconds: 5 };
  const ground = composeLayer({ box: field, shapes: pitchSvg(field) });
  const passing = composeLayer({ box: ball, at: 0.3, motion, shapes: ballSvg(ball) });
  const note = disclaimer(field);
  const sides = art.teams.flatMap((team, at) => cornerShirt({ team, box, at }));

  return [ground, passing, note, ...sides];
}

function sparkle({ box, at }: { box: Box; at: number }): SceneLayer {
  const until = at + CUP.glint;

  return composeLayer({ box, at, until, shapes: sparkSvg(box) });
}

function companions({ art, box }: ArtFrame): SceneLayer[] {
  const [team] = art.teams;
  if (!team) {
    return [];
  }

  const slot = inside({ box, left: box.width - COMPANION.left, top: box.height - COMPANION.top, width: COMPANION.width, height: COMPANION.height });

  return jersey({ team, box: slot, at: 0.6 });
}

function sparks(cup: Box): SceneLayer[] {
  const size = cup.width;
  const spots = SPARKS.map(({ across, offset, top, at }) => ({ left: size * across + offset, top, at }));

  const glints = spots.map(({ left, top, at }) => glintAt({ cup, left, top, at }));

  return glints;
}

function glintAt({ cup, left, top, at }: { cup: Box; left: number; top: number; at: number }): SceneLayer {
  const spot = inside({ box: cup, left, top, width: CUP.spark, height: CUP.spark });

  return sparkle({ box: spot, at });
}

function trophy(frame: ArtFrame): SceneLayer[] {
  const { box } = frame;
  const size = Math.min(box.height, box.width * CUP.share);
  const cupLeft = (box.width - size) / 2;
  const cup = inside({ box, left: cupLeft, top: box.height - size, width: size, height: size });
  const motion = { type: SceneMotionType.SLIDE, dy: 260, seconds: 1.1 };
  const rising = composeLayer({ box: cup, at: 0.1, motion, shapes: cupSvg(cup) });
  const glints = sparks(cup);
  const sides = companions(frame);

  return [rising, ...glints, ...sides];
}

function bench(frame: ArtFrame): SceneLayer[] {
  const { box } = frame;
  const size = Math.min(box.height, box.width * DUGOUT.share);
  const left = (box.width - size) / 2 - DUGOUT.shift;
  const seat = inside({ box, left, top: box.height - size, width: size, height: size });
  const motion = { type: SceneMotionType.SLIDE, dx: -200, seconds: 0.9 };
  const dugout = composeLayer({ box: seat, at: 0.1, motion, shapes: benchSvg(seat) });
  const sides = companions(frame);

  return [dugout, ...sides];
}

function gavel({ box, accent }: ArtFrame): SceneLayer[] {
  const size = Math.min(box.height - HAMMER.above, box.width * HAMMER.share);
  const left = (box.width - size) / 2;
  const hammerLeft = left + size * HAMMER.head;
  const hammerTop = box.height - size - HAMMER.above;
  const hammer = inside({ box, left: hammerLeft, top: hammerTop, width: size, height: size });
  const blockWidth = size * HAMMER.blockShare;
  const block = inside({ box, left, top: box.height - HAMMER.blockTop, width: blockWidth, height: HAMMER.blockHeight });
  const motion = { type: SceneMotionType.STRIKE, amount: 0.75, seconds: 1.3 };
  const base = composeLayer({ box: block, shapes: gavelBlockSvg(block) });
  const swinging = composeLayer({ box: hammer, at: 0.2, motion, shapes: gavelSvg(hammer) });
  const floorWidth = blockWidth + HAMMER.floorSpread + HAMMER.floorSpread;
  const underline = inside({ box, left: left - HAMMER.floorSpread, top: box.height - HAMMER.floorHeight, width: floorWidth, height: HAMMER.floorHeight });
  const stroke = rectSvg({ box: underline, fill: accent, radius: 4 });
  const floor = composeLayer({ box: underline, at: 0.4, shapes: stroke });

  return [base, swinging, floor];
}

function heartbeat({ box, accent, at }: { box: Box; accent: string; at: number }): SceneLayer {
  const width = box.width / PULSE.pieces;
  const piece = inside({ box, left: width * at, top: box.height - PULSE.fromBottom, width, height: PULSE.height });
  const shapes = pulseSvg({ box: piece, color: accent });
  const shownAt = PULSE.first + at * PULSE.stagger;

  return composeLayer({ box: piece, at: shownAt, shapes });
}

function medical({ box, accent }: ArtFrame): SceneLayer[] {
  const size = Math.min(box.height - BAG.under, box.width * BAG.share);
  const bagLeft = (box.width - size) / 2;
  const bag = inside({ box, left: bagLeft, top: 0, width: size, height: size });
  const motion = { type: SceneMotionType.SLIDE, dx: -260, seconds: 0.8 };
  const carried = composeLayer({ box: bag, at: 0.1, motion, shapes: medicalSvg(bag) });
  const pulses = Array.from(Array(PULSE.pieces).keys(), (at) => heartbeat({ box, accent, at }));

  return [carried, ...pulses];
}

function spinningBall({ box, accent }: ArtFrame): SceneLayer[] {
  const size = Math.min(box.height - BALL.under, box.width * BALL.share);
  const left = (box.width - size) / 2;
  const sphere = inside({ box, left, top: 0, width: size, height: size });
  const ground = inside({ box, left, top: box.height - BALL.shadowTop, width: size, height: BALL.shadowHeight });
  const motion = { type: SceneMotionType.SPIN, seconds: 7 };
  const stroke = rectSvg({ box: ground, fill: accent, radius: 8, opacity: 0.7 });
  const rolling = composeLayer({ box: sphere, at: 0.1, motion, shapes: ballSvg(sphere) });
  const shadow = composeLayer({ box: ground, at: 0.2, shapes: stroke });

  return [rolling, shadow];
}

function lamp({ tower, at }: { tower: Box; at: number }): SceneLayer {
  const shownAt = TOWER.first + at * TOWER.stagger;

  return composeLayer({ box: tower, at: shownAt, shapes: lampSvg(tower) });
}

function stadium({ box, accent }: ArtFrame): SceneLayer[] {
  const size = Math.min(box.height, box.width * TOWER.share);
  const towers = [0, box.width - size].map((left) => inside({ box, left, top: box.height - size, width: size, height: size }));
  const masts = towers.map((tower) => composeLayer({ box: tower, shapes: floodlightSvg(tower) }));
  const lamps = towers.map((tower, at) => lamp({ tower, at }));
  const ground = inside({ box, left: 0, top: box.height - TOWER.line, width: box.width, height: TOWER.line });
  const stroke = rectSvg({ box: ground, fill: accent, radius: 7 });
  const touchline = composeLayer({ box: ground, at: 0.2, shapes: stroke });

  return [...masts, ...lamps, touchline];
}

const DRAWINGS: Partial<Record<FootballSceneKind, (frame: ArtFrame) => SceneLayer[]>> = {
  [FootballSceneKind.SHIRTS]: shirts,
  [FootballSceneKind.TRANSFER]: transfer,
  [FootballSceneKind.PITCH]: pitch,
  [FootballSceneKind.TROPHY]: trophy,
  [FootballSceneKind.BENCH]: bench,
  [FootballSceneKind.GAVEL]: gavel,
  [FootballSceneKind.MEDICAL]: medical,
  [FootballSceneKind.CALENDAR]: calendar,
  [FootballSceneKind.NUMBER]: figureCount,
  [FootballSceneKind.RANK]: ranking,
  [FootballSceneKind.QUOTE]: quoted,
  [FootballSceneKind.BALL]: spinningBall,
  [FootballSceneKind.STADIUM]: stadium,
};

/** Các lớp hình minh hoạ của một kiểu; thiếu dữ liệu để vẽ thì vẽ quả bóng. */
export function artLayers({ kind, frame }: { kind: FootballSceneKind; frame: ArtFrame }): SceneLayer[] {
  const draw = DRAWINGS[kind] ?? spinningBall;
  const layers = draw(frame);

  return layers.length ? layers : spinningBall(frame);
}
