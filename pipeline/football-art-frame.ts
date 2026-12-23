import { FONT_HEADLINE, SCENE_COLORS } from "@/lib/football/constants/scene-style.constant";
import { TEAM_KITS, UNKNOWN_KIT } from "@/lib/football/constants/team-kits.constant";
import { SceneMotionType } from "@/lib/football/enums/SceneMotionType.enum";
import { TextAnchor } from "@/lib/football/enums/TextAnchor.enum";
import type { SceneArt } from "@/lib/football/scene-art-choice";
import { footballTeamName } from "@/lib/football/teams";
import { shirtSvg } from "./football-art-shapes";
import { composeLayer, type Box, type SceneLayer, type TextBlock } from "./football-scene-draw";

const NAME_HEIGHT = 78;
const SHIRT_RISE = 90;
const NAME_SIZE = 46;
const NAME_DELAY = 0.25;
const SMALLEST_TEXT = 20;

/** Vùng và màu để vẽ hình của một cảnh. */
export interface ArtFrame {
  /** Dữ liệu hình. */
  art: SceneArt;
  /** Vùng vẽ. */
  box: Box;
  /** Màu nhấn. */
  accent: string;
}

/** Một dòng chữ canh giữa trong hình. */
export interface Label {
  /** Vùng chứa chữ. */
  box: Box;
  /** Chữ. */
  text: string;
  /** Cỡ lớn nhất. */
  size: number;
  /** Màu chữ. */
  color?: string;
  /** Họ font. */
  family?: string;
  /** Số dòng tối đa. */
  maxLines?: number;
}

/** Vị trí một phần hình so với vùng cha. */
export interface Placement {
  /** Vùng cha. */
  box: Box;
  /** Lệch trái. */
  left: number;
  /** Lệch trên. */
  top: number;
  /** Bề ngang. */
  width: number;
  /** Chiều cao. */
  height: number;
}

/** Áo của một đội đặt vào một vùng. */
export interface Jersey {
  /** Mã đội. */
  team: string;
  /** Vùng chứa áo và tên. */
  box: Box;
  /** Giây bắt đầu hiện. */
  at: number;
  /** Trượt lên bao nhiêu px. */
  rise?: number;
  /** Trượt vào từ bên bao nhiêu px; âm là từ trái. */
  slide?: number;
  /** Tên ghi dưới áo trung tính khi đội chưa có màu. */
  fallbackName?: string;
}

/** Khối chữ canh giữa. */
export function label({ box, text, size, color = SCENE_COLORS.text, family = FONT_HEADLINE, maxLines = 1 }: Label): TextBlock {
  return { box, text, size, color, family, maxLines, minSize: SMALLEST_TEXT, anchor: TextAnchor.MIDDLE };
}

/** Vùng con, làm tròn tới pixel. */
export function inside({ box, left, top, width, height }: Placement): Box {
  const x = Math.round(box.x + left);
  const y = Math.round(box.y + top);

  return { x, y, width: Math.round(width), height: Math.round(height) };
}

/** Áo kèm tên đội bên dưới, trượt lên rồi đứng yên; đội chưa có màu riêng mặc áo trung tính. */
export function jersey({ team, box, at, rise = SHIRT_RISE, slide = 0, fallbackName }: Jersey): SceneLayer[] {
  const kit = TEAM_KITS[team] ?? { ...UNKNOWN_KIT, name: fallbackName ?? footballTeamName(team) };
  const cloth = { x: box.x, y: box.y, width: box.width, height: box.height - NAME_HEIGHT };
  const nameBox = { x: box.x, y: box.y + cloth.height, width: box.width, height: NAME_HEIGHT };
  const shapes = shirtSvg({ box: cloth, kit });
  const motion = { type: SceneMotionType.SLIDE, dx: slide, dy: rise, seconds: 0.7 };
  const name = label({ box: nameBox, text: kit.name, size: NAME_SIZE });
  const namedAt = at + NAME_DELAY;
  const shirt = composeLayer({ box: cloth, at, motion, shapes });
  const caption = composeLayer({ box: nameBox, at: namedAt, blocks: [name] });

  return [shirt, caption];
}
