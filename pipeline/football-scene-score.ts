import { FRAME_WIDTH } from "@/lib/football/constants/scene.constant";
import { FONT_HEADLINE, SCENE_COLORS } from "@/lib/football/constants/scene-style.constant";
import { SceneMotionType } from "@/lib/football/enums/SceneMotionType.enum";
import { TextAnchor } from "@/lib/football/enums/TextAnchor.enum";
import type { ThemeColors } from "@/lib/football/scene-colors";
import type { SceneMatch } from "@/lib/football/scenes";
import { jersey } from "./football-art-frame";
import { composeLayer, rectSvg, type Box, type SceneLayer, type TextBlock } from "./football-scene-draw";

const SIDE = { edge: 110, top: 304, width: 540, height: 448, delay: 0.1, slide: 700 };
const HOME_TAG = { y: 252, height: 50, label: "SÂN NHÀ" };
const SCORE = { x: 670, y: 318, width: 580, height: 330, size: 300, delay: 0.7, drop: 90 };
const SHOOTOUT = { y: 650, height: 82, size: 60, label: "Luân lưu" };
const WHEN = { y: 250, height: 62, size: 50 };

interface Line {
  box: Box;
  text: string;
  size: number;
  color: string;
  at: number;
}

function centred({ box, text, size, color, at }: Line): SceneLayer {
  const block: TextBlock = { box, text, size, color, family: FONT_HEADLINE, minSize: 28, maxLines: 1, anchor: TextAnchor.MIDDLE };

  return composeLayer({ box, at, blocks: [block] });
}

function sideLayers({ match, at }: { match: SceneMatch; at: number }): SceneLayer[] {
  const isHome = at === 0;
  const name = isHome ? match.home : match.away;
  const x = isHome ? SIDE.edge : FRAME_WIDTH - SIDE.edge - SIDE.width;
  const slide = isHome ? -SIDE.slide : SIDE.slide;
  const box = { x, y: SIDE.top, width: SIDE.width, height: SIDE.height };
  const team = match.teams?.[at] ?? name;

  return jersey({ team, box, at: SIDE.delay, rise: 0, slide, fallbackName: name });
}

function scoreFigure({ homeScore, awayScore, when }: SceneMatch): SceneLayer {
  const text = homeScore === null ? when : `${homeScore} - ${awayScore}`;
  const box = { x: SCORE.x, y: SCORE.y, width: SCORE.width, height: SCORE.height };
  const figure: TextBlock = { box, text, size: SCORE.size, color: SCENE_COLORS.text, family: FONT_HEADLINE, minSize: 60, maxLines: 1, anchor: TextAnchor.MIDDLE };
  const motion = { type: SceneMotionType.SLIDE, dy: SCORE.drop, seconds: 0.45 };

  return composeLayer({ box, at: SCORE.delay, motion, blocks: [figure] });
}

function shootoutLayers({ match, colors }: { match: SceneMatch; colors: ThemeColors }): SceneLayer[] {
  const { penalties } = match;
  if (!penalties) {
    return [];
  }

  const box = { x: SCORE.x, y: SHOOTOUT.y, width: SCORE.width, height: SHOOTOUT.height };
  const text = `${SHOOTOUT.label} ${penalties.home} - ${penalties.away}`;

  return [centred({ box, text, size: SHOOTOUT.size, color: colors.accent, at: 1.2 })];
}

function homeTag({ match, colors }: { match: SceneMatch; colors: ThemeColors }): SceneLayer[] {
  if (!match.venueKnown) {
    return [];
  }

  const box = { x: SIDE.edge, y: HOME_TAG.y, width: SIDE.width, height: HOME_TAG.height };

  return [centred({ box, text: HOME_TAG.label, size: 40, color: colors.accent, at: 0.9 })];
}

/** Bảng tỉ số lớn: áo hai đội vào từ hai bên, tỉ số rơi vào giữa. */
export function scoreLayers({ match, colors }: { match: SceneMatch; colors: ThemeColors }): SceneLayer[] {
  const sides = [0, 1].flatMap((at) => sideLayers({ match, at }));
  const when = { x: SCORE.x, y: WHEN.y, width: SCORE.width, height: WHEN.height };
  const date = centred({ box: when, text: match.when, size: WHEN.size, color: SCENE_COLORS.muted, at: 1 });
  const plate = { x: SCORE.x, y: SCORE.y, width: SCORE.width, height: SCORE.height };
  const backing = composeLayer({ box: plate, at: 0.4, shapes: rectSvg({ box: plate, fill: colors.panel, radius: 28 }) });
  const figure = scoreFigure(match);
  const shootout = shootoutLayers({ match, colors });
  const tag = homeTag({ match, colors });

  return [...sides, backing, figure, ...shootout, date, ...tag];
}
