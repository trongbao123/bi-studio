import { FRAME_HEIGHT, FRAME_WIDTH, MATCHES_PER_CARD, SCENE_LABELS } from "@/lib/football/constants/scene.constant";
import {
  FALLBACK_TEAM_COLOR,
  FONT_BODY,
  FONT_HEADLINE,
  KIND_ACCENTS,
  SCENE_COLORS,
  SUBTITLE_STYLE,
  TEAM_COLORS,
} from "@/lib/football/constants/scene-style.constant";
import { FootballSceneKind } from "@/lib/football/enums/FootballSceneKind.enum";
import { TextAnchor } from "@/lib/football/enums/TextAnchor.enum";
import type { SceneCue } from "@/lib/football/scene-input";
import type { TableRow } from "@/lib/football/scene-table";
import type { FootballScene, SceneMatch } from "@/lib/football/scenes";
import { measureText, textBlock, wrapText, type Box, type SceneLayer, type TextBlock } from "./football-scene-draw";

const LEFT = 110;
const CONTENT_WIDTH = 1700;
const ISSUE_EXCERPT_CHARS = 60;
const BADGE_PADDING = 100;
const BADGE_MAX_WIDTH = 760;
const BADGE_SLANT = 30;
const BADGE_TEXT_INSET = 70;
const NOTE_INSET = 28;
const NOTE_PADDING = 60;
const HEADLINE_INDENT = 70;
const MIRRORED_EDGE_X = 1786;
const FRAME_INSET = 8;
const CARD_PADDING = 70;
const CARD_TEXT_WIDTH = 1560;
const POINT_SHIFTED_X = 260;
const TEAM_PADDING = 30;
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

/** Một chu kỳ sọc nền (px); nền trượt đúng chu kỳ này thì liền mạch. */
export const STRIPE_PERIOD = 320;
/** Chiều cao thanh chạy trên đỉnh khung. */
export const PROGRESS_HEIGHT = 12;

interface Shape {
  box: Box;
  fill: string;
  radius?: number;
  opacity?: number;
}

interface Layering {
  box: Box;
  at: number;
  shapes?: string;
  blocks: TextBlock[];
}

interface Column {
  x: number;
  width: number;
  anchor: TextAnchor;
}

const TABLE_COLUMNS: readonly Column[] = [
  { x: 130, width: 90, anchor: TextAnchor.MIDDLE },
  { x: 280, width: 840, anchor: TextAnchor.START },
  { x: 1150, width: 160, anchor: TextAnchor.MIDDLE },
  { x: 1360, width: 180, anchor: TextAnchor.MIDDLE },
  { x: 1580, width: 200, anchor: TextAnchor.MIDDLE },
];

function rect({ box, fill, radius = 0, opacity = 1 }: Shape): string {
  return `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="${radius}" fill="${fill}" opacity="${opacity}"/>`;
}

function layer({ box, at, shapes = "", blocks }: Layering): SceneLayer {
  const drawn = blocks.map(textBlock);
  const words = drawn.map((block) => block.body);
  const texts = drawn.flatMap((block) => block.texts);
  const body = `${shapes}${words.join("")}`;

  return { box, at, body, texts };
}

const UNOFFICIAL_BADGES: readonly string[] = [SCENE_LABELS.rumour, SCENE_LABELS.unclear];

function accentOf({ badge, kind }: FootballScene): string {
  const tone = UNOFFICIAL_BADGES.includes(badge) ? FootballSceneKind.RUMOUR : kind;
  const accent = KIND_ACCENTS[tone];

  return accent;
}

function badgeLayer(scene: FootballScene): SceneLayer {
  const accent = accentOf(scene);
  const measured = measureText({ text: scene.badge, size: 54, family: FONT_HEADLINE });
  const padded = Math.ceil(measured) + BADGE_PADDING;
  const width = Math.min(BADGE_MAX_WIDTH, padded);
  const box = { x: LEFT, y: 70, width, height: 92 };
  const right = LEFT + width;
  const slanted = right - BADGE_SLANT;
  const shapes = `<path d="M${LEFT} 70 H${right} L${slanted} 162 H${LEFT} Z" fill="${accent}"/>`;
  const inner = { x: LEFT + BADGE_SLANT, y: 74, width: width - BADGE_TEXT_INSET, height: 84 };
  const label = { box: inner, text: scene.badge, family: FONT_HEADLINE, size: 54, minSize: 32, maxLines: 1, color: SCENE_COLORS.ink };

  return layer({ box, at: 0, shapes, blocks: [label] });
}

function stampLayer(scene: FootballScene): SceneLayer {
  const box = { x: 1010, y: 78, width: 800, height: 76 };
  const stamp: TextBlock = { box, text: scene.stamp, family: FONT_HEADLINE, size: 44, minSize: 28, maxLines: 1, color: SCENE_COLORS.muted, anchor: TextAnchor.END };

  return layer({ box, at: 0, blocks: [stamp] });
}

function noteLayers({ scene, box, at }: { scene: FootballScene; box: Box; at: number }): SceneLayer[] {
  if (!scene.note) {
    return [];
  }

  const inner = { x: box.x + NOTE_INSET, y: box.y, width: box.width - NOTE_INSET - NOTE_INSET, height: box.height };
  const measured = measureText({ text: scene.note, size: 42, family: FONT_BODY });
  const padded = Math.ceil(measured) + NOTE_PADDING;
  const width = Math.min(box.width, padded);
  const panel = { x: box.x, y: box.y, width, height: box.height };
  const shapes = rect({ box: panel, fill: SCENE_COLORS.panel, radius: 10 });
  const note = { box: inner, text: scene.note, family: FONT_BODY, size: 42, minSize: 26, maxLines: 1, color: SCENE_COLORS.text };

  return [layer({ box, at, shapes, blocks: [note] })];
}

function introLayers(scene: FootballScene): SceneLayer[] {
  const accent = KIND_ACCENTS[scene.kind];
  const titleArea = { x: LEFT, y: 210, width: CONTENT_WIDTH, height: 310 };
  const titleBox = { x: LEFT, y: 210, width: CONTENT_WIDTH, height: 270 };
  const title = { box: titleBox, text: scene.title, family: FONT_HEADLINE, size: 200, minSize: 90, maxLines: 1, color: SCENE_COLORS.text };
  const ruleBox = { x: LEFT, y: 492, width: 620, height: 16 };
  const rule = rect({ box: ruleBox, fill: accent });
  const dateBox = { x: LEFT, y: 520, width: CONTENT_WIDTH, height: 108 };
  const date = { box: dateBox, text: scene.note, family: FONT_HEADLINE, size: 66, minSize: 40, maxLines: 1, color: accent };
  const bodyBox = { x: LEFT, y: 640, width: CONTENT_WIDTH, height: 195 };
  const body = { box: bodyBox, text: scene.body, family: FONT_BODY, size: 64, minSize: 36, maxLines: 2, color: SCENE_COLORS.text };
  const heading = layer({ box: titleArea, at: 0.1, shapes: rule, blocks: [title] });
  const day = layer({ box: dateBox, at: 0.5, blocks: [date] });
  const programme = layer({ box: bodyBox, at: 0.9, blocks: [body] });

  return [heading, day, programme];
}

function headlineLayers(scene: FootballScene): SceneLayer[] {
  const mirrored = scene.variant % 2 === 1;
  const edgeX = mirrored ? MIRRORED_EDGE_X : LEFT;
  const textX = mirrored ? LEFT : LEFT + HEADLINE_INDENT;
  const edgeBox = { x: edgeX, y: 230, width: 24, height: 460 };
  const edge = rect({ box: edgeBox, fill: KIND_ACCENTS[scene.kind] });
  const titleBox = { x: textX, y: 220, width: CONTENT_WIDTH - HEADLINE_INDENT, height: 480 };
  const title = { box: titleBox, text: scene.title, family: FONT_HEADLINE, size: 132, minSize: 60, maxLines: 4, color: SCENE_COLORS.text };
  const card = { x: LEFT, y: 220, width: CONTENT_WIDTH, height: 480 };
  const noteBox = { x: LEFT, y: 745, width: CONTENT_WIDTH, height: 84 };
  const badge = badgeLayer(scene);
  const main = layer({ box: card, at: 0.15, shapes: edge, blocks: [title] });
  const note = noteLayers({ scene, box: noteBox, at: 0.8 });

  return [badge, main, ...note];
}

function rumourLayers(scene: FootballScene): SceneLayer[] {
  const accent = KIND_ACCENTS[scene.kind];
  const card = { x: LEFT, y: 215, width: CONTENT_WIDTH, height: 490 };
  const frameX = LEFT + FRAME_INSET;
  const frameWidth = CONTENT_WIDTH - FRAME_INSET - FRAME_INSET;
  const frame = `<rect x="${frameX}" y="223" width="${frameWidth}" height="474" rx="16" fill="${SCENE_COLORS.panel}" stroke="${accent}" stroke-width="10" stroke-dasharray="48 20"/>`;
  const titleBox = { x: LEFT + CARD_PADDING, y: 250, width: CARD_TEXT_WIDTH, height: 420 };
  const title: TextBlock = { box: titleBox, text: scene.title, family: FONT_HEADLINE, size: 116, minSize: 56, maxLines: 4, color: SCENE_COLORS.text, anchor: TextAnchor.MIDDLE };
  const noteBox = { x: LEFT, y: 745, width: CONTENT_WIDTH, height: 84 };
  const badge = badgeLayer(scene);
  const main = layer({ box: card, at: 0.15, shapes: frame, blocks: [title] });
  const note = noteLayers({ scene, box: noteBox, at: 0.6 });

  return [badge, main, ...note];
}

function pointLayers(scene: FootballScene): SceneLayer[] {
  const accent = accentOf(scene);
  const shiftedRight = scene.variant % 2 === 0;
  const panelX = shiftedRight ? POINT_SHIFTED_X : LEFT;
  const headingBox = { x: LEFT, y: 182, width: CONTENT_WIDTH, height: 150 };
  const heading = { box: headingBox, text: scene.title, family: FONT_HEADLINE, size: 54, minSize: 34, maxLines: 2, color: accent };
  const card = { x: panelX, y: 345, width: 1550, height: 385 };
  const stripeBox = { x: panelX, y: 345, width: 16, height: 385 };
  const back = rect({ box: card, fill: SCENE_COLORS.panel, radius: 18, opacity: 0.92 });
  const edge = rect({ box: stripeBox, fill: accent });
  const shapes = `${back}${edge}`;
  const bodyBox = { x: panelX + CARD_PADDING, y: 365, width: 1420, height: 345 };
  const body = { box: bodyBox, text: scene.body, family: FONT_BODY, size: 76, minSize: 40, maxLines: 4, color: SCENE_COLORS.text };
  const noteBox = { x: LEFT, y: 750, width: CONTENT_WIDTH, height: 80 };
  const badge = badgeLayer(scene);
  const top = layer({ box: headingBox, at: 0, blocks: [heading] });
  const main = layer({ box: card, at: 0.2, shapes, blocks: [body] });
  const note = noteLayers({ scene, box: noteBox, at: 0.5 });

  return [badge, top, main, ...note];
}

const teamColor = (team: string) => TEAM_COLORS[team] ?? FALLBACK_TEAM_COLOR;

const scoreText = ({ homeScore, awayScore, when }: SceneMatch) => (homeScore === null ? when : `${homeScore} - ${awayScore}`);

function teamCard({ team, x, at }: { team: string; x: number; at: number }): SceneLayer {
  const card = { x, y: 270, width: 620, height: 440 };
  const stripeBox = { x, y: 270, width: 620, height: 46 };
  const color = teamColor(team);
  const back = rect({ box: card, fill: SCENE_COLORS.panel, radius: 14 });
  const edge = rect({ box: stripeBox, fill: color });
  const shapes = `${back}${edge}`;
  const nameBox = { x: x + TEAM_PADDING, y: 330, width: 560, height: 360 };
  const shown = team.toUpperCase();
  const name: TextBlock = { box: nameBox, text: shown, family: FONT_HEADLINE, size: 118, minSize: 44, maxLines: 3, color: SCENE_COLORS.text, anchor: TextAnchor.MIDDLE };

  return layer({ box: card, at, shapes, blocks: [name] });
}

function duelLayers(match: SceneMatch): SceneLayer[] {
  const centre = { x: 750, y: 340, width: 420, height: 300 };
  const score = scoreText(match);
  const figure: TextBlock = { box: centre, text: score, family: FONT_HEADLINE, size: 230, minSize: 60, maxLines: 1, color: SCENE_COLORS.text, anchor: TextAnchor.MIDDLE };
  const dateBox = { x: LEFT, y: 735, width: CONTENT_WIDTH, height: 80 };
  const date: TextBlock = { box: dateBox, text: match.when, family: FONT_HEADLINE, size: 48, minSize: 32, maxLines: 1, color: SCENE_COLORS.muted, anchor: TextAnchor.MIDDLE };
  const home = teamCard({ team: match.home, x: LEFT, at: 0.15 });
  const away = teamCard({ team: match.away, x: 1190, at: 0.35 });
  const numbers = layer({ box: centre, at: 0.9, blocks: [figure] });
  const played = layer({ box: dateBox, at: 1.2, blocks: [date] });

  return [home, away, numbers, played];
}

function matchRow({ match, at, count }: { match: SceneMatch; at: number; count: number }): SceneLayer {
  const emptyRows = MATCHES_PER_CARD - count;
  const offset = (emptyRows * ROW_PITCH) / 2;
  const y = ROWS_TOP + offset + at * ROW_PITCH;
  const row = { x: LEFT, y, width: CONTENT_WIDTH, height: 102 };
  const homeBox = { x: LEFT, y, width: 22, height: 102 };
  const awayBox = { x: 1788, y, width: 22, height: 102 };
  const scoreBox = { x: 790, y: y + SCORE_INSET, width: 340, height: 86 };
  const homeColor = teamColor(match.home);
  const awayColor = teamColor(match.away);
  const back = rect({ box: row, fill: SCENE_COLORS.panel });
  const homeStripe = rect({ box: homeBox, fill: homeColor });
  const awayStripe = rect({ box: awayBox, fill: awayColor });
  const scoreBack = rect({ box: scoreBox, fill: SCENE_COLORS.backgroundBottom, radius: 10 });
  const shapes = `${back}${homeStripe}${awayStripe}${scoreBack}`;
  const name = { family: FONT_HEADLINE, size: 58, minSize: 28, maxLines: 1, color: SCENE_COLORS.text };
  const home: TextBlock = { ...name, box: { x: 160, y, width: 600, height: 102 }, text: match.home, anchor: TextAnchor.END };
  const away: TextBlock = { ...name, box: { x: 1160, y, width: 600, height: 102 }, text: match.away };
  const score = scoreText(match);
  const middle: TextBlock = { ...name, box: { x: 805, y, width: 310, height: 102 }, text: score, anchor: TextAnchor.MIDDLE };
  const delay = ROW_DELAY + at * ROW_STAGGER;

  return layer({ box: row, at: delay, shapes, blocks: [home, middle, away] });
}

function leagueHeading({ scene, width = CONTENT_WIDTH }: { scene: FootballScene; width?: number }): SceneLayer {
  const box = { x: LEFT, y: 176, width, height: 70 };
  const color = KIND_ACCENTS[scene.kind];
  const heading = { box, text: scene.title, family: FONT_HEADLINE, size: 48, minSize: 32, maxLines: 1, color };

  return layer({ box, at: 0, blocks: [heading] });
}

function matchLayers(scene: FootballScene): SceneLayer[] {
  const [first] = scene.matches;
  const count = scene.matches.length;
  const rows = scene.matches.map((match, at) => matchRow({ match, at, count }));
  const cards = count === 1 ? duelLayers(first) : rows;
  const badge = badgeLayer(scene);
  const heading = leagueHeading({ scene });

  return [badge, heading, ...cards];
}

function tableCell({ text, column, y, color }: { text: string; column: Column; y: number; color: string }): TextBlock {
  const { x, width, anchor } = column;
  const box = { x, y, width, height: CELL_HEIGHT };

  return { box, text, family: FONT_HEADLINE, size: 42, minSize: 26, maxLines: 1, color, anchor };
}

function tableCells({ cells, y, color }: { cells: string[]; y: number; color: string }): TextBlock[] {
  return cells.map((text, at) => tableCell({ text, column: TABLE_COLUMNS[at], y, color }));
}

function tableRow({ row, at }: { row: TableRow; at: number }): SceneLayer {
  const y = TABLE_TOP + at * TABLE_PITCH;
  const box = { x: LEFT, y, width: CONTENT_WIDTH, height: 52 };
  const inkTop = y - CELL_OVERHANG;
  const inkBox = { x: LEFT, y: inkTop, width: CONTENT_WIDTH, height: CELL_HEIGHT };
  const stripeBox = { x: 240, y, width: 14, height: 52 };
  const color = teamColor(row.team);
  const back = rect({ box, fill: SCENE_COLORS.panel, opacity: 0.94 });
  const edge = rect({ box: stripeBox, fill: color });
  const shapes = `${back}${edge}`;
  const difference = row.goalDiff > 0 ? `+${row.goalDiff}` : String(row.goalDiff);
  const cells = [String(row.rank), row.team, String(row.played), difference, String(row.points)];
  const blocks = tableCells({ cells, y: inkTop, color: SCENE_COLORS.text });
  const delay = ROW_DELAY + at * TABLE_STAGGER;

  return layer({ box: inkBox, at: delay, shapes, blocks });
}

function tableLayers(scene: FootballScene): SceneLayer[] {
  const box = { x: LEFT, y: TABLE_TOP - CELL_HEIGHT, width: CONTENT_WIDTH, height: CELL_HEIGHT };
  const cells = ["#", "ĐỘI", "TRẬN", "HIỆU SỐ", "ĐIỂM"];
  const blocks = tableCells({ cells, y: box.y, color: SCENE_COLORS.muted });
  const header = layer({ box, at: 0, blocks });
  const rows = scene.rows.map((row, at) => tableRow({ row, at }));
  const sourceBox = { x: 900, y: 178, width: 910, height: 60 };
  const source: TextBlock = { box: sourceBox, text: scene.note, family: FONT_BODY, size: 32, minSize: 24, maxLines: 1, color: SCENE_COLORS.muted, anchor: TextAnchor.END };
  const badge = badgeLayer(scene);
  const heading = leagueHeading({ scene, width: 760 });
  const credit = layer({ box: sourceBox, at: 0, blocks: [source] });

  return [badge, heading, credit, header, ...rows];
}

function outroLayers(scene: FootballScene): SceneLayer[] {
  const accent = KIND_ACCENTS[scene.kind];
  const titleBox = { x: LEFT, y: 260, width: CONTENT_WIDTH, height: 320 };
  const title: TextBlock = { box: titleBox, text: scene.title, family: FONT_HEADLINE, size: 220, minSize: 100, maxLines: 1, color: SCENE_COLORS.text, anchor: TextAnchor.MIDDLE };
  const ruleBox = { x: 660, y: 590, width: 600, height: 18 };
  const rule = rect({ box: ruleBox, fill: accent });
  const dateBox = { x: LEFT, y: 630, width: CONTENT_WIDTH, height: 100 };
  const date: TextBlock = { box: dateBox, text: scene.note, family: FONT_HEADLINE, size: 66, minSize: 40, maxLines: 1, color: accent, anchor: TextAnchor.MIDDLE };
  const card = { x: LEFT, y: 260, width: CONTENT_WIDTH, height: 360 };
  const main = layer({ box: card, at: 0.1, shapes: rule, blocks: [title] });
  const when = layer({ box: dateBox, at: 0.5, blocks: [date] });

  return [main, when];
}

const LAYOUTS: Readonly<Record<FootballSceneKind, (scene: FootballScene) => SceneLayer[]>> = {
  [FootballSceneKind.INTRO]: introLayers,
  [FootballSceneKind.HEADLINE]: headlineLayers,
  [FootballSceneKind.RUMOUR]: rumourLayers,
  [FootballSceneKind.POINT]: pointLayers,
  [FootballSceneKind.SCORE]: matchLayers,
  [FootballSceneKind.FIXTURES]: matchLayers,
  [FootballSceneKind.TABLE]: tableLayers,
  [FootballSceneKind.OUTRO]: outroLayers,
};

/** Các lớp chữ và thẻ của một cảnh, mọi lớp nằm trên vùng phụ đề. */
export function sceneLayers(scene: FootballScene): SceneLayer[] {
  const layout = LAYOUTS[scene.kind];
  const content = layout(scene);
  if (scene.kind === FootballSceneKind.INTRO) {
    return content;
  }

  const stamp = stampLayer(scene);

  return [stamp, ...content];
}

/** Nền tĩnh của một loại cảnh. */
export function backgroundSvg(accent: string): string {
  const { backgroundTop, backgroundBottom, subtitleBand } = SCENE_COLORS;
  const gradient = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${backgroundTop}"/><stop offset="1" stop-color="${backgroundBottom}"/></linearGradient></defs>`;
  const full = { x: 0, y: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT };
  const bandBox = { x: 0, y: 875, width: FRAME_WIDTH, height: 205 };
  const edgeBox = { x: 0, y: 869, width: FRAME_WIDTH, height: 6 };
  const base = rect({ box: full, fill: "url(#g)" });
  const wedge = `<path d="M1380 0 H${FRAME_WIDTH} V${FRAME_HEIGHT} H980 Z" fill="${accent}" opacity="0.10"/>`;
  const band = rect({ box: bandBox, fill: subtitleBand, opacity: 0.85 });
  const edge = rect({ box: edgeBox, fill: accent });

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

  return rect({ box, fill: accent });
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
