import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import type { SceneContent } from "./scene-content";
import type { FootballIllustration } from "./scene-input";

const ILLUSTRATION_LIMIT = 3;
const KEPT_KINDS: readonly FootballSceneKind[] = [
  FootballSceneKind.SCORE,
  FootballSceneKind.NUMBER,
  FootballSceneKind.RANK,
  FootballSceneKind.QUOTE,
  FootballSceneKind.CALENDAR,
];

interface Segment {
  contents: SceneContent[];
  storyIds: string[];
  illustrations?: FootballIllustration[];
}

/**
 * Xen 2-3 cảnh tranh toàn khung vào một tin có tranh; cảnh dẫn đầu và cảnh mang số liệu giữ nguyên.
 * @param segment - nội dung các cảnh của đoạn, mã tin và tranh được cấp
 */
export function illustrateScenes({ contents, storyIds, illustrations = [] }: Segment): SceneContent[] {
  const files = illustrations.filter((item) => storyIds.includes(item.storyId)).map((item) => item.file);
  if (files.length === 0) {
    return contents;
  }

  const drawn = [...contents];
  let used = 0;
  for (const [at, content] of contents.entries()) {
    const free = at % 2 === 1 && used < ILLUSTRATION_LIMIT;
    if (free && !KEPT_KINDS.includes(content.kind)) {
      drawn[at] = painted({ content, illustration: files[used % files.length] });
      used += 1;
    }
  }

  return drawn;
}

function painted({ content, illustration }: { content: SceneContent; illustration: string }): SceneContent {
  const art = { teams: [], dashed: content.art.dashed };

  return { ...content, kind: FootballSceneKind.ILLUSTRATION, art, illustration };
}
