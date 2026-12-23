import { FRAME_HEIGHT, FRAME_WIDTH, MATCHES_PER_CARD } from "@/lib/football/constants/scene.constant";
import {
  FALLBACK_TEAM_COLOR,
  FONT_BODY,
  FONT_HEADLINE,
  SCENE_COLORS,
  SUBTITLE_STYLE,
  TEAM_COLORS,
} from "@/lib/football/constants/scene-style.constant";
import { FootballSceneKind } from "@/lib/football/enums/FootballSceneKind.enum";
import { SceneMotionType } from "@/lib/football/enums/SceneMotionType.enum";
import { TextAnchor } from "@/lib/football/enums/TextAnchor.enum";
import { themeColors, type ThemeColors } from "@/lib/football/scene-colors";
import type { SceneCue } from "@/lib/football/scene-input";
import type { TableRow } from "@/lib/football/scene-table";
import type { FootballScene, SceneMatch } from "@/lib/football/scenes";
import { artLayers } from "./football-art";
import { composeLayer, measureText, rectSvg, wrapText, type SceneLayer, type TextBlock } from "./football-scene-draw";

const LEFT = 110;
const CONTENT_WIDTH = 1700;
const ISSUE_EXCERPT_CHARS = 60;
const BADGE_PADDING = 100;
const BADGE_MAX_WIDTH = 760;
const BADGE_SLANT = 30;
const BADGE_TEXT_INSET = 70;
const NOTE_INSET = 28;
const NOTE_PADDING = 60;
const ROWS_TOP = 260;
const ROW_PITCH = 114;
const SCORE_INSET = 8;
const ROW_DELAY = 0.15;
const ROW_STAGGER = 0.3;
const TABLE_TOP = 298;
const TABLE_PITCH = 54;
const TABLE_STAGGER = 0.12;
const CELL_HEIGHT = 62;
const CELL_OVERHANG = 5;
const MIRRORED_TEXT_X = 950;
const HEADLINE_ART_X = 1090;
const DASH_INSET = 6;
const TITLE_INDENT = 50;
const PICTURE = { short: 420, tall: 505, left: 180, right: 540 };

/** Một chu kỳ sọc nền (px); nền trượt đúng chu kỳ này thì liền mạch. */
export const STRIPE_PERIOD = 320;
/** Chiều cao thanh chạy trên đỉnh khung. */
export const PROGRESS_HEIGHT = 12;

interface Column {
  x: number;
  width: number;
  anchor: TextAnchor;
}

interface Painted {
  scene: FootballScene;
  colors: ThemeColors;
}

const TABLE_COLUMNS: readonly Column[] = [
  { x: 130, width: 90, anchor: TextAnchor.MIDDLE },
  { x: 280, width: 840, anchor: TextAnchor.START },
  { x: 1150, width: 160, anchor: TextAnchor.MIDDLE },
  { x: 1360, width: 180, anchor: TextAnchor.MIDDLE },
  { x: 1580, width: 200, anchor: TextAnchor.MIDDLE },
];

const slideIn = { type: SceneMotionType.SLIDE, dx: -90, seconds: 0.5 };

function badgeLayer({ scene, colors }: Painted): SceneLayer {
  const measured = measureText({ text: scene.badge, size: 54, family: FONT_HEADLINE });
  const padded = Math.ceil(measured) + BADGE_PADDING;
  const width = Math.min(BADGE_MAX_WIDTH, padded);
  const box = { x: LEFT, y: 70, width, height: 92 };
  const right = LEFT + width;
  const slanted = right - BADGE_SLANT;
  const shapes = `<path d="M${LEFT} 70 H${right} L${slanted} 162 H${LEFT} Z" fill="${colors.accent}"/>`;
  const inner = { x: LEFT + BADGE_SLANT, y: 74, width: width - BADGE_TEXT_INSET, height: 84 };
  const caption = { box: inner, text: scene.badge, family: FONT_HEADLINE, size: 54, minSize: 32, maxLines: 1, color: SCENE_COLORS.ink };

  return composeLayer({ box, motion: slideIn, shapes, blocks: [caption] });
}

function stampLayer({ scene }: Painted): SceneLayer {
  const box = { x: 1010, y: 78, width: 800, height: 76 };
  const stamp: TextBlock = { box, text: scene.stamp, family: FONT_HEADLINE, size: 44, minSize: 28, maxLines: 1, color: SCENE_COLORS.muted, anchor: TextAnchor.END };

  return composeLayer({ box, blocks: [stamp] });
}

function noteLayers({ scene, colors }: Painted): SceneLayer[] {
  if (!scene.note) {
    return [];
  }

  const box = { x: LEFT, y: 762, width: CONTENT_WIDTH, height: 80 };
  const inner = { x: box.x + NOTE_INSET, y: box.y, width: box.width - NOTE_INSET - NOTE_INSET, height: box.height };
  const measured = measureText({ text: scene.note, size: 40, family: FONT_BODY });
  const padded = Math.ceil(measured) + NOTE_PADDING;
  const width = Math.min(box.width, padded);
  const panel = { x: box.x, y: box.y, width, height: box.height };
  const shapes = rectSvg({ box: panel, fill: colors.panel, radius: 10 });
  const note = { box: inner, text: scene.note, family: FONT_BODY, size: 40, minSize: 26, maxLines: 1, color: SCENE_COLORS.text };

  return [composeLayer({ box, at: 0.6, shapes, blocks: [note] })];
}

function headlineLayers(painted: Painted): SceneLayer[] {
  const { scene, colors } = painted;
  const mirrored = scene.variant % 2 === 1;
  const textX = mirrored ? MIRRORED_TEXT_X : LEFT;
  const artX = mirrored ? LEFT : HEADLINE_ART_X;
  const rumoured = scene.kind === FootballSceneKind.RUMOUR;
  const card = { x: textX, y: 205, width: 860, height: 535 };
  const frameX = textX + DASH_INSET;
  const frame = `<rect x="${frameX}" y="211" width="848" height="523" rx="16" fill="${colors.panel}" stroke="${colors.accent}" stroke-width="8" stroke-dasharray="44 18"/>`;
  const rail = rectSvg({ box: { x: textX, y: 240, width: 18, height: 465 }, fill: colors.accent });
  const titleBox = { x: textX + TITLE_INDENT, y: 225, width: 770, height: 495 };
  const title = { box: titleBox, text: scene.title, family: FONT_HEADLINE, size: 108, minSize: 46, maxLines: 6, color: SCENE_COLORS.text };
  const backing = rumoured ? frame : rail;
  const headline = composeLayer({ box: card, at: 0.1, motion: slideIn, shapes: backing, blocks: [title] });
  const artBox = { x: artX, y: 240, width: 720, height: 480 };
  const kind = scene.art.icon ?? FootballSceneKind.BALL;
  const drawing = artLayers({ kind, frame: { art: scene.art, box: artBox, accent: colors.accent } });

  return [badgeLayer(painted), ...drawing, headline, ...noteLayers(painted)];
}

function pictureLayers(painted: Painted): SceneLayer[] {
  const { scene, colors } = painted;
  const shifted = scene.variant % 2 === 1;
  const kickerBox = { x: LEFT, y: 172, width: CONTENT_WIDTH, height: 130 };
  const kicker = { box: kickerBox, text: scene.title, family: FONT_HEADLINE, size: 52, minSize: 32, maxLines: 2, color: colors.accent };
  const heading = composeLayer({ box: kickerBox, motion: slideIn, blocks: [kicker] });
  const height = scene.note ? PICTURE.short : PICTURE.tall;
  const x = shifted ? PICTURE.right : PICTURE.left;
  const artBox = { x, y: 320, width: 1200, height };
  const drawing = artLayers({ kind: scene.kind, frame: { art: scene.art, box: artBox, accent: colors.accent } });

  return [badgeLayer(painted), heading, ...drawing, ...noteLayers(painted)];
}

function introLayers({ scene, colors }: Painted): SceneLayer[] {
  const titleBox = { x: LEFT, y: 180, width: 900, height: 330 };
  const title = { box: titleBox, text: scene.title, family: FONT_HEADLINE, size: 170, minSize: 80, maxLines: 2, color: SCENE_COLORS.text };
  const ruleBox = { x: LEFT, y: 520, width: 520, height: 16 };
  const rule = rectSvg({ box: ruleBox, fill: colors.accent });
  const dateBox = { x: LEFT, y: 545, width: 900, height: 100 };
  const date = { box: dateBox, text: scene.note, family: FONT_HEADLINE, size: 60, minSize: 40, maxLines: 1, color: colors.accent };
  const bodyBox = { x: LEFT, y: 655, width: 900, height: 195 };
  const body = { box: bodyBox, text: scene.body, family: FONT_BODY, size: 56, minSize: 32, maxLines: 3, color: SCENE_COLORS.text };
  const artBox = { x: 1070, y: 220, width: 740, height: 560 };
  const kind = scene.art.icon ?? FootballSceneKind.BALL;
  const drawing = artLayers({ kind, frame: { art: scene.art, box: artBox, accent: colors.accent } });
  const heading = composeLayer({ box: titleBox, at: 0.1, motion: slideIn, blocks: [title] });
  const underline = composeLayer({ box: ruleBox, at: 0.4, motion: { type: SceneMotionType.SLIDE, dx: -520, seconds: 0.8 }, shapes: rule });
  const day = composeLayer({ box: dateBox, at: 0.5, blocks: [date] });
  const programme = composeLayer({ box: bodyBox, at: 0.9, blocks: [body] });

  return [heading, underline, day, programme, ...drawing];
}

function chapterLayers({ scene, colors }: Painted): SceneLayer[] {
  const upper = { x: 0, y: 250, width: FRAME_WIDTH, height: 40 };
  const lower = { x: 0, y: 640, width: FRAME_WIDTH, height: 40 };
  const nameBox = { x: LEFT, y: 310, width: CONTENT_WIDTH, height: 310 };
  const name: TextBlock = { box: nameBox, text: scene.body, family: FONT_HEADLINE, size: 210, minSize: 100, maxLines: 1, color: SCENE_COLORS.text, anchor: TextAnchor.MIDDLE };
  const fromLeft = { type: SceneMotionType.SLIDE, dx: -FRAME_WIDTH, seconds: 0.55 };
  const fromRight = { type: SceneMotionType.SLIDE, dx: FRAME_WIDTH, seconds: 0.55 };
  const zoomed = { type: SceneMotionType.SLIDE, dy: 80, seconds: 0.45 };
  const top = composeLayer({ box: upper, motion: fromLeft, shapes: rectSvg({ box: upper, fill: colors.accent }) });
  const bottom = composeLayer({ box: lower, motion: fromRight, shapes: rectSvg({ box: lower, fill: colors.accent }) });
  const region = composeLayer({ box: nameBox, at: 0.2, motion: zoomed, blocks: [name] });

  return [top, bottom, region];
}

const teamColor = (team: string) => TEAM_COLORS[team] ?? FALLBACK_TEAM_COLOR;

const scoreText = ({ homeScore, awayScore, when }: SceneMatch) => (homeScore === null ? when : `${homeScore} - ${awayScore}`);

function teamCard({ team, x, at, panel }: { team: string; x: number; at: number; panel: string }): SceneLayer {
  const card = { x, y: 270, width: 620, height: 440 };
  const stripeBox = { x, y: 270, width: 620, height: 46 };
  const color = teamColor(team);
  const back = rectSvg({ box: card, fill: panel, radius: 14 });
  const edge = rectSvg({ box: stripeBox, fill: color });
  const shapes = `${back}${edge}`;
  const nameBox = { x: x + BADGE_SLANT, y: 330, width: 560, height: 360 };
  const shown = team.toUpperCase();
  const name: TextBlock = { box: nameBox, text: shown, family: FONT_HEADLINE, size: 118, minSize: 44, maxLines: 3, color: SCENE_COLORS.text, anchor: TextAnchor.MIDDLE };

  return composeLayer({ box: card, at, shapes, blocks: [name] });
}

function duelLayers({ match, colors }: { match: SceneMatch; colors: ThemeColors }): SceneLayer[] {
  const centre = { x: 750, y: 340, width: 420, height: 300 };
  const score = scoreText(match);
  const figure: TextBlock = { box: centre, text: score, family: FONT_HEADLINE, size: 230, minSize: 60, maxLines: 1, color: SCENE_COLORS.text, anchor: TextAnchor.MIDDLE };
  const dateBox = { x: LEFT, y: 735, width: CONTENT_WIDTH, height: 80 };
  const date: TextBlock = { box: dateBox, text: match.when, family: FONT_HEADLINE, size: 48, minSize: 32, maxLines: 1, color: SCENE_COLORS.muted, anchor: TextAnchor.MIDDLE };
  const home = teamCard({ team: match.home, x: LEFT, at: 0.15, panel: colors.panel });
  const away = teamCard({ team: match.away, x: 1190, at: 0.35, panel: colors.panel });
  const numbers = composeLayer({ box: centre, at: 0.9, blocks: [figure] });
  const played = composeLayer({ box: dateBox, at: 1.2, blocks: [date] });

  return [home, away, numbers, played];
}

interface Row {
  match: SceneMatch;
  at: number;
  count: number;
  colors: ThemeColors;
}

function matchRow({ match, at, count, colors }: Row): SceneLayer {
  const emptyRows = MATCHES_PER_CARD - count;
  const offset = (emptyRows * ROW_PITCH) / 2;
  const y = ROWS_TOP + offset + at * ROW_PITCH;
  const row = { x: LEFT, y, width: CONTENT_WIDTH, height: 102 };
  const homeBox = { x: LEFT, y, width: 22, height: 102 };
  const awayBox = { x: 1788, y, width: 22, height: 102 };
  const scoreBox = { x: 790, y: y + SCORE_INSET, width: 340, height: 86 };
  const homeColor = teamColor(match.home);
  const awayColor = teamColor(match.away);
  const back = rectSvg({ box: row, fill: colors.panel });
  const homeStripe = rectSvg({ box: homeBox, fill: homeColor });
  const awayStripe = rectSvg({ box: awayBox, fill: awayColor });
  const scoreBack = rectSvg({ box: scoreBox, fill: colors.bottom, radius: 10 });
  const shapes = `${back}${homeStripe}${awayStripe}${scoreBack}`;
  const name = { family: FONT_HEADLINE, size: 58, minSize: 28, maxLines: 1, color: SCENE_COLORS.text };
  const home: TextBlock = { ...name, box: { x: 160, y, width: 600, height: 102 }, text: match.home, anchor: TextAnchor.END };
  const away: TextBlock = { ...name, box: { x: 1160, y, width: 600, height: 102 }, text: match.away };
  const score = scoreText(match);
  const middle: TextBlock = { ...name, box: { x: 805, y, width: 310, height: 102 }, text: score, anchor: TextAnchor.MIDDLE };
  const delay = ROW_DELAY + at * ROW_STAGGER;

  return composeLayer({ box: row, at: delay, motion: slideIn, shapes, blocks: [home, middle, away] });
}

function leagueHeading({ scene, colors, width = CONTENT_WIDTH }: Painted & { width?: number }): SceneLayer {
  const box = { x: LEFT, y: 176, width, height: 70 };
  const heading = { box, text: scene.title, family: FONT_HEADLINE, size: 48, minSize: 32, maxLines: 1, color: colors.accent };

  return composeLayer({ box, blocks: [heading] });
}

function matchLayers(painted: Painted): SceneLayer[] {
  const { scene, colors } = painted;
  const [first] = scene.matches;
  const count = scene.matches.length;
  const rows = scene.matches.map((match, at) => matchRow({ match, at, count, colors }));
  const cards = count === 1 ? duelLayers({ match: first, colors }) : rows;

  return [badgeLayer(painted), leagueHeading(painted), ...cards];
}

function tableCell({ text, column, y, color }: { text: string; column: Column; y: number; color: string }): TextBlock {
  const { x, width, anchor } = column;
  const box = { x, y, width, height: CELL_HEIGHT };

  return { box, text, family: FONT_HEADLINE, size: 42, minSize: 26, maxLines: 1, color, anchor };
}

function tableCells({ cells, y, color }: { cells: string[]; y: number; color: string }): TextBlock[] {
  return cells.map((text, at) => tableCell({ text, column: TABLE_COLUMNS[at], y, color }));
}

function tableRow({ row, at, panel }: { row: TableRow; at: number; panel: string }): SceneLayer {
  const y = TABLE_TOP + at * TABLE_PITCH;
  const box = { x: LEFT, y, width: CONTENT_WIDTH, height: 52 };
  const inkTop = y - CELL_OVERHANG;
  const inkBox = { x: LEFT, y: inkTop, width: CONTENT_WIDTH, height: CELL_HEIGHT };
  const stripeBox = { x: 240, y, width: 14, height: 52 };
  const color = teamColor(row.team);
  const back = rectSvg({ box, fill: panel, opacity: 0.94 });
  const edge = rectSvg({ box: stripeBox, fill: color });
  const shapes = `${back}${edge}`;
  const difference = row.goalDiff > 0 ? `+${row.goalDiff}` : String(row.goalDiff);
  const cells = [String(row.rank), row.team, String(row.played), difference, String(row.points)];
  const blocks = tableCells({ cells, y: inkTop, color: SCENE_COLORS.text });
  const delay = ROW_DELAY + at * TABLE_STAGGER;
  const motion = { type: SceneMotionType.SLIDE, dy: TABLE_PITCH, seconds: 0.5 };

  return composeLayer({ box: inkBox, at: delay, motion, shapes, blocks });
}

function tableLayers(painted: Painted): SceneLayer[] {
  const { scene, colors } = painted;
  const box = { x: LEFT, y: TABLE_TOP - CELL_HEIGHT, width: CONTENT_WIDTH, height: CELL_HEIGHT };
  const cells = ["#", "ĐỘI", "TRẬN", "HIỆU SỐ", "ĐIỂM"];
  const blocks = tableCells({ cells, y: box.y, color: SCENE_COLORS.muted });
  const header = composeLayer({ box, blocks });
  const rows = scene.rows.map((row, at) => tableRow({ row, at, panel: colors.panel }));
  const sourceBox = { x: 900, y: 178, width: 910, height: 60 };
  const source: TextBlock = { box: sourceBox, text: scene.note, family: FONT_BODY, size: 32, minSize: 24, maxLines: 1, color: SCENE_COLORS.muted, anchor: TextAnchor.END };
  const heading = leagueHeading({ scene, colors, width: BADGE_MAX_WIDTH });
  const credit = composeLayer({ box: sourceBox, blocks: [source] });

  return [badgeLayer(painted), heading, credit, header, ...rows];
}

function outroLayers({ scene, colors }: Painted): SceneLayer[] {
  const titleBox = { x: LEFT, y: 260, width: CONTENT_WIDTH, height: 320 };
  const title: TextBlock = { box: titleBox, text: scene.title, family: FONT_HEADLINE, size: 220, minSize: 100, maxLines: 1, color: SCENE_COLORS.text, anchor: TextAnchor.MIDDLE };
  const ruleBox = { x: 660, y: 590, width: 600, height: 18 };
  const rule = rectSvg({ box: ruleBox, fill: colors.accent });
  const dateBox = { x: LEFT, y: 630, width: CONTENT_WIDTH, height: 100 };
  const date: TextBlock = { box: dateBox, text: scene.note, family: FONT_HEADLINE, size: 66, minSize: 40, maxLines: 1, color: colors.accent, anchor: TextAnchor.MIDDLE };
  const card = { x: LEFT, y: 260, width: CONTENT_WIDTH, height: 360 };
  const main = composeLayer({ box: card, at: 0.1, shapes: rule, blocks: [title] });
  const when = composeLayer({ box: dateBox, at: 0.5, blocks: [date] });

  return [main, when];
}

const LAYOUTS: Partial<Record<FootballSceneKind, (painted: Painted) => SceneLayer[]>> = {
  [FootballSceneKind.INTRO]: introLayers,
  [FootballSceneKind.CHAPTER]: chapterLayers,
  [FootballSceneKind.HEADLINE]: headlineLayers,
  [FootballSceneKind.RUMOUR]: headlineLayers,
  [FootballSceneKind.SCORE]: matchLayers,
  [FootballSceneKind.FIXTURES]: matchLayers,
  [FootballSceneKind.TABLE]: tableLayers,
  [FootballSceneKind.OUTRO]: outroLayers,
};

const UNSTAMPED: readonly FootballSceneKind[] = [FootballSceneKind.INTRO, FootballSceneKind.CHAPTER];

/** Các lớp của một cảnh, mọi lớp nằm trên vùng phụ đề. */
export function sceneLayers(scene: FootballScene): SceneLayer[] {
  const colors = themeColors(scene.theme);
  const painted = { scene, colors };
  const layout = LAYOUTS[scene.kind] ?? pictureLayers;
  const content = layout(painted);
  if (UNSTAMPED.includes(scene.kind)) {
    return content;
  }

  const stamp = stampLayer(painted);

  return [stamp, ...content];
}

/** Nền tĩnh theo màu của cảnh. */
export function backgroundSvg({ top, bottom, panel, accent }: ThemeColors): string {
  const gradient = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>`;
  const full = { x: 0, y: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT };
  const bandBox = { x: 0, y: 875, width: FRAME_WIDTH, height: 205 };
  const edgeBox = { x: 0, y: 869, width: FRAME_WIDTH, height: 6 };
  const base = rectSvg({ box: full, fill: "url(#g)" });
  const wedge = `<path d="M1380 0 H${FRAME_WIDTH} V${FRAME_HEIGHT} H980 Z" fill="${accent}" opacity="0.08"/>`;
  const band = rectSvg({ box: bandBox, fill: panel });
  const edge = rectSvg({ box: edgeBox, fill: accent });

  return `${gradient}${base}${wedge}${band}${edge}`;
}

function diagonal(at: number): string {
  const x = at * STRIPE_PERIOD;

  return `<path d="M${x} 0 h120 l-460 869 h-120 Z" fill="${SCENE_COLORS.text}" opacity="0.06"/>`;
}

/** Dải sọc chéo rộng hơn khung một chu kỳ, để trượt liên tục. */
export function stripesSvg(): string {
  const span = FRAME_WIDTH + FRAME_HEIGHT;
  const count = Math.ceil(span / STRIPE_PERIOD) + 2;
  const stripes = Array.from(Array(count).keys(), diagonal);

  return stripes.join("");
}

/** Thanh chạy báo tiến độ cảnh. */
export function progressSvg(accent: string): string {
  const box = { x: 0, y: 0, width: FRAME_WIDTH, height: PROGRESS_HEIGHT };

  return rectSvg({ box, fill: accent });
}

/** Phụ đề phải vừa số dòng cho phép ở đúng cỡ sẽ đốt. */
export function subtitleIssues(cues: SceneCue[]): string[] {
  const { fontSize: size, marginH, maxLines } = SUBTITLE_STYLE;
  const maxWidth = FRAME_WIDTH - marginH - marginH;
  const overflowing = cues.filter((cue) => wrapText({ text: cue.text, size, family: FONT_BODY, maxWidth }).length > maxLines);

  return overflowing.map(overflowNote);
}

function overflowNote({ start, text }: SceneCue): string {
  const second = start.toFixed(1);
  const excerpt = text.slice(0, ISSUE_EXCERPT_CHARS);
  const note = `Phụ đề quá ${SUBTITLE_STYLE.maxLines} dòng ở giây ${second}: "${excerpt}"`;

  return note;
}
