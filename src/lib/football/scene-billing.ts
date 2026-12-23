import { BOTH_SIDES_PATTERN } from "./constants/scene-facts.constant";
import type { SceneContent } from "./scene-content";
import { teamsNamed } from "./scene-facts";
import { billedTeams, statedPairs } from "./scene-meetings";

interface Spoken {
  content: SceneContent;
  text: string;
  known: readonly string[];
}

function quietTeams({ content, text, known }: Spoken): string[] {
  const { teams } = content.art;
  if (BOTH_SIDES_PATTERN.test(text)) {
    return billedTeams({ teams, pairs: known });
  }

  const main = teamsNamed(content.title).at(0) ?? teams.at(0);

  return main === undefined ? [] : [main];
}

/**
 * Áo trên cảnh là đội câu đang đọc nêu; câu không nêu đội nào thì chỉ đội chính của tin.
 *
 * @remarks Cảnh số và thứ hạng đã gắn đội sở hữu nên giữ nguyên.
 * @param request - nội dung cảnh, khúc đang đọc và các cặp đấu có trong dữ liệu
 */
export function spokenContent({ content, text, known }: Spoken): SceneContent {
  const { art } = content;
  const owned = art.figure !== undefined || art.rank !== undefined;
  if (owned || art.teams.length === 0) {
    return content;
  }

  const named = teamsNamed(text);
  const pairs = [...known, ...statedPairs(text)];
  const teams = named.length > 0 ? billedTeams({ teams: named, pairs }) : quietTeams({ content, text, known });

  return { ...content, art: { ...art, teams } };
}
