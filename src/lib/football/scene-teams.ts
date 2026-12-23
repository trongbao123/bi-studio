import { CLAUSE_BOUNDARY, CLAUSE_SUBJECT_LEAD, SCENE_TEAM_ALIASES, SPELLED_NUMBERS, SPELLED_PATTERN, TEAM_NICKNAMES } from "./constants/scene-facts.constant";
import { TEAM_KITS } from "./constants/team-kits.constant";
import { locateFootballTeams, type TeamSpan } from "./teams";

/** Mọi chỗ nhắc đội, gồm cả cách gọi ngắn dùng cho hình. */
export function sceneTeamSpans(text: string): TeamSpan[] {
  return locateFootballTeams({ text, extra: SCENE_TEAM_ALIASES });
}

/** Mã các đội được nhắc, theo thứ tự xuất hiện, không lặp. */
export function sceneTeams(text: string): string[] {
  const teams = sceneTeamSpans(text).map((span) => span.team);
  const unique = new Set(teams);

  return [...unique];
}

/**
 * Thay biệt danh bằng tên đội, chỉ khi đội ấy đã được nêu trong đoạn.
 * @param request - khúc đang đọc và cả đoạn chứa nó
 */
export function resolveNicknames({ text, context }: { text: string; context: string }): string {
  const named = sceneTeams(context);
  const nicknames = named.flatMap(nicknamesOf);

  return nicknames.reduce((rest, { nickname, name }) => rest.replace(new RegExp(nickname, "giu"), name), text);
}

function nicknamesOf(team: string): { nickname: string; name: string }[] {
  const called = TEAM_NICKNAMES[team] ?? [];

  return called.map((nickname) => ({ nickname, name: TEAM_KITS[team].name }));
}

function digitsOf(word: string): string {
  const value = SPELLED_NUMBERS.indexOf(word.toLowerCase()) + 1;

  return String(value);
}

/** Đổi số viết bằng chữ đứng trước "điểm", "bàn" thành chữ số. */
export function spellNumbers(text: string): string {
  return text.replace(SPELLED_PATTERN, digitsOf);
}

function opensWithTeam(clause: string): boolean {
  const first = sceneTeamSpans(clause).at(0);
  if (first === undefined) {
    return false;
  }

  const lead = clause.slice(0, first.start);

  return CLAUSE_SUBJECT_LEAD.test(lead);
}

/** Cắt câu tại vế mở đầu bằng một đội khác, để hình đổi áo đúng lúc đội ấy được đọc. */
export function clauseUnits(sentence: string): string[] {
  const units: string[] = [];
  for (const clause of sentence.split(CLAUSE_BOUNDARY)) {
    const current = units.at(-1);
    if (current === undefined) {
      units.push(clause);
      continue;
    }

    const turns = sceneTeams(current).length > 0 && opensWithTeam(clause);
    if (turns) {
      units.push(clause);
    } else {
      units[units.length - 1] = `${current} ${clause}`;
    }
  }

  return units;
}
