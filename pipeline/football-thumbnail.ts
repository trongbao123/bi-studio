import { writeFile } from "node:fs/promises";
import path from "node:path";
import { BULLETIN_NAMES, FRAME_HEIGHT, FRAME_WIDTH, SCENE_LABELS, TRANSFER_STATES } from "@/lib/football/constants/scene.constant";
import { FONT_BODY, FONT_HEADLINE, KIND_ACCENTS, SCENE_COLORS } from "@/lib/football/constants/scene-style.constant";
import { FootballSceneKind } from "@/lib/football/enums/FootballSceneKind.enum";
import type { FootballSceneStory, FootballScriptInput } from "@/lib/football/scene-input";
import { bulletinDate, withoutScores } from "@/lib/football/scene-text";
import { runFootballFfmpeg } from "./football-ffmpeg";
import { rasterize, textBlock, type Box, type SceneLayer, type TextBlock } from "./football-scene-draw";
import { backgroundSvg, stripesSvg } from "./football-scene-svg";

const THUMBNAIL_WIDTH = 1280;
const PANEL_PADDING = 30;

function labelPanel({ box, fill }: { box: Box; fill: string }): string {
  const x = box.x - PANEL_PADDING;
  const width = box.width + PANEL_PADDING + PANEL_PADDING;

  return `<rect x="${x}" y="${box.y}" width="${width}" height="${box.height}" rx="14" fill="${fill}"/>`;
}

function labelLayer({ block, fill }: { block: TextBlock; fill?: string }): SceneLayer {
  const { box } = block;
  const panel = fill ? labelPanel({ box, fill }) : "";
  const { body, texts } = textBlock(block);

  return { box, texts, at: 0, body: `${panel}${body}` };
}

function badgeText({ story, fallback }: { story?: FootballSceneStory; fallback: string }): string {
  const badges: Record<string, string> = { [TRANSFER_STATES.rumour]: SCENE_LABELS.rumour, [TRANSFER_STATES.unclear]: SCENE_LABELS.unclear };

  return badges[story?.transfer ?? ""] ?? fallback;
}

/** Chữ thumbnail lấy nguyên từ tít tin nặng nhất; tin chưa chính thức giữ nhãn và tên báo. */
export function thumbnailLayers({ stories, title, edition, date }: FootballScriptInput): SceneLayer[] {
  const [story] = stories;
  const editionName = BULLETIN_NAMES[edition];
  const badge = badgeText({ story, fallback: editionName });
  const unofficial = badge !== editionName;
  const accent = KIND_ACCENTS[unofficial ? FootballSceneKind.RUMOUR : FootballSceneKind.HEADLINE];
  const headline = withoutScores(story?.headline ?? title);
  const names = story?.outlets.join(", ");
  const source = unofficial && names ? `${SCENE_LABELS.accordingTo} ${names}` : bulletinDate(date);
  const badgeBlock = { box: { x: 130, y: 70, width: 760, height: 150 }, text: badge, family: FONT_HEADLINE, size: 104, minSize: 60, maxLines: 1, color: SCENE_COLORS.ink };
  const headlineBlock = { box: { x: 100, y: 260, width: 1720, height: 620 }, text: headline.toUpperCase(), family: FONT_HEADLINE, size: 210, minSize: 96, maxLines: 3, color: SCENE_COLORS.text };
  const sourceBlock = { box: { x: 100, y: 910, width: 1720, height: 110 }, text: source, family: FONT_BODY, size: 66, minSize: 40, maxLines: 1, color: accent };

  return [labelLayer({ block: badgeBlock, fill: accent }), labelLayer({ block: headlineBlock }), labelLayer({ block: sourceBlock })];
}

/** Vẽ `thumbnail.jpg` 1280×720 vào `dir`. */
export async function footballThumbnail({ input, dir, signal }: { input: FootballScriptInput; dir: string; signal?: AbortSignal }): Promise<string> {
  const layers = thumbnailLayers(input);
  const stripes = stripesSvg();
  const background = backgroundSvg(KIND_ACCENTS[FootballSceneKind.HEADLINE]);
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
