import { writeFile } from "node:fs/promises";
import path from "node:path";
import { BULLETIN_NAMES, FRAME_HEIGHT, FRAME_WIDTH, SCENE_LABELS, TRANSFER_STATES } from "@/lib/football/constants/scene.constant";
import { FONT_BODY, FONT_HEADLINE, SCENE_COLORS } from "@/lib/football/constants/scene-style.constant";
import { FootballSceneKind } from "@/lib/football/enums/FootballSceneKind.enum";
import type { ArtChoice } from "@/lib/football/scene-art-choice";
import { themeColors } from "@/lib/football/scene-colors";
import { teamsNamed } from "@/lib/football/scene-facts";
import type { FootballSceneStory, FootballScriptInput } from "@/lib/football/scene-input";
import { billedTeams, knownPairs, statedPairs } from "@/lib/football/scene-meetings";
import { storyView, type StoryView } from "@/lib/football/scene-story";
import { bulletinDate, shortTitle } from "@/lib/football/scene-text";
import { artLayers } from "./football-art";
import { runFootballFfmpeg } from "./football-ffmpeg";
import { composeLayer, measureText, rasterize, rectSvg, type SceneLayer, type TextBlock } from "./football-scene-draw";
import { backgroundSvg, stripesSvg } from "./football-scene-svg";

const THUMBNAIL_WIDTH = 1280;
const BADGE_SIZE = 96;
const BADGE_PADDING = 70;
const EDGE = 90;

function badgeText({ story, fallback }: { story?: FootballSceneStory; fallback: string }): string {
  const badges: Record<string, string> = { [TRANSFER_STATES.rumour]: SCENE_LABELS.rumour, [TRANSFER_STATES.unclear]: SCENE_LABELS.unclear };

  return badges[story?.transfer ?? ""] ?? fallback;
}

function viewOf({ stories, title }: FootballScriptInput): StoryView {
  const [top] = stories;
  const story = top ?? { storyIds: [], headline: title, outlets: [], transfer: "" };

  return storyView({ story, text: title });
}

function pictureOf({ view, title, known }: { view: StoryView; title: string; known: string[] }): ArtChoice {
  const named = teamsNamed(`${title}. ${view.title}`);
  const pairs = [...known, ...statedPairs(title)];
  const shown = billedTeams({ teams: named, pairs });
  const teams = view.grave ? [] : shown;
  const art = { teams, dashed: view.unofficial, from: view.move?.from, to: view.move?.to };
  if (view.move) {
    return { kind: FootballSceneKind.TRANSFER, art };
  }
  if (teams.length) {
    return { kind: FootballSceneKind.SHIRTS, art };
  }

  const [topic] = view.facts.topics;
  const fallback = view.grave ? FootballSceneKind.STADIUM : FootballSceneKind.BALL;

  return { kind: topic ?? fallback, art };
}

interface Tagged {
  badge: string;
  accent: string;
}

function badgeLayer({ badge, accent }: Tagged): SceneLayer {
  const measured = measureText({ text: badge, size: BADGE_SIZE, family: FONT_HEADLINE });
  const width = Math.ceil(measured) + BADGE_PADDING + BADGE_PADDING;
  const box = { x: EDGE, y: 60, width, height: 150 };
  const textBox = { x: EDGE + BADGE_PADDING, y: 60, width: width - BADGE_PADDING, height: 150 };
  const caption: TextBlock = { box: textBox, text: badge, family: FONT_HEADLINE, size: BADGE_SIZE, minSize: 56, maxLines: 1, color: SCENE_COLORS.ink };
  const shapes = rectSvg({ box, fill: accent, radius: 14 });

  return composeLayer({ box, shapes, blocks: [caption] });
}

/** Chữ lấy từ tít kịch bản, hình từ tin nặng nhất; tin chưa chính thức giữ nhãn và tên báo. */
export function thumbnailLayers(script: FootballScriptInput): SceneLayer[] {
  const { stories, title, edition, date } = script;
  const [story] = stories;
  const view = viewOf(script);
  const { accent } = themeColors(view.theme);
  const editionName = BULLETIN_NAMES[edition];
  const badge = badgeText({ story, fallback: editionName });
  const unofficial = badge !== editionName;
  const names = story?.outlets.join(", ");
  const source = unofficial && names ? `${SCENE_LABELS.accordingTo} ${names}` : bulletinDate(date);
  const headlineBox = { x: EDGE, y: 250, width: 920, height: 610 };
  const shown = shortTitle(title).toUpperCase();
  const headline = { box: headlineBox, text: shown, family: FONT_HEADLINE, size: 220, minSize: 80, maxLines: 5, color: SCENE_COLORS.text };
  const sourceBox = { x: EDGE, y: 910, width: 1740, height: 110 };
  const credit = { box: sourceBox, text: source, family: FONT_BODY, size: 66, minSize: 40, maxLines: 1, color: accent };
  const known = knownPairs(script);
  const choice = pictureOf({ view, title, known });
  const frame = { art: choice.art, box: { x: 1060, y: 190, width: 800, height: 660 }, accent };
  const drawing = artLayers({ kind: choice.kind, frame });
  const settled = drawing.filter((layer) => layer.until === undefined);
  const tag = badgeLayer({ badge, accent });
  const words = composeLayer({ box: headlineBox, blocks: [headline] });
  const foot = composeLayer({ box: sourceBox, blocks: [credit] });

  return [...settled, tag, words, foot];
}

/** Vẽ `thumbnail.jpg` 1280×720 vào `dir`. */
export async function footballThumbnail({ input, dir, signal }: { input: FootballScriptInput; dir: string; signal?: AbortSignal }): Promise<string> {
  const layers = thumbnailLayers(input);
  const view = viewOf(input);
  const colors = themeColors(view.theme);
  const stripes = stripesSvg();
  const background = backgroundSvg(colors);
  const words = layers.map((layer) => layer.body).join("");
  const body = `${background}${stripes}${words}`;
  const box = { x: 0, y: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT };
  const png = await rasterize({ body, box, outputWidth: THUMBNAIL_WIDTH });
  const source = path.join(dir, "thumbnail.png");
  const out = path.join(dir, "thumbnail.jpg");

  await writeFile(source, png);
  const args = ["-i", source, "-frames:v", "1", "-q:v", "2", out];

  await runFootballFfmpeg({ args, signal });

  return out;
}
