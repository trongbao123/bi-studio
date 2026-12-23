import { MEETING_GAP_CHARS, MEETING_PATTERN } from "./constants/scene-facts.constant";
import { TEAM_KITS } from "./constants/team-kits.constant";
import type { PremierLeagueFixture } from "./fixtures";
import type { SceneMatch } from "./scene-content";
import type { FootballScriptInput } from "./scene-input";
import { dayText, kickoffText, narrationSentences } from "./scene-text";
import type { ListedResult } from "./script-prompts";
import { detectFootballTeams, locateFootballTeams, type TeamSpan } from "./teams";

/** Mã đội của một tên đội bất kỳ; tên lạ thì giữ nguyên tên. */
export function teamKey(name: string): string {
  const [team] = detectFootballTeams(name);

  return team ?? name;
}

/** Khoá một cặp đấu, không phân sân. */
export function pairKey(teams: readonly string[]): string {
  return teams.toSorted().join("|");
}

const sidesOf = ({ home, away }: { home: string; away: string }) => [teamKey(home), teamKey(away)];

/** Thẻ của một trận FPL đã đá. */
export function fplMatch({ home, away, homeScore, awayScore, kickoff }: PremierLeagueFixture): SceneMatch {
  const when = kickoffText(kickoff);
  const teams = sidesOf({ home, away });

  return { home, away, homeScore, awayScore, when, teams, venueKnown: true };
}

function shownName(name: string): string {
  const kit = TEAM_KITS[teamKey(name)];
  const shown = kit?.name ?? name;

  return shown;
}

/** Thẻ của một trận giải khác đã được xác nhận; giờ đá là giả định nên chỉ ghi ngày. */
export function confirmedMatch({ home, away, homeScore, awayScore, kickoff, league, sources, venueKnown, penalties }: ListedResult): SceneMatch {
  const teams = sidesOf({ home, away });
  const card = { home: shownName(home), away: shownName(away), homeScore, awayScore, teams, league, sources };
  const shootout = penalties ? { home: penalties.home, away: penalties.away } : null;
  const when = dayText(kickoff);

  return { ...card, when, venueKnown: venueKnown ?? false, penalties: shootout };
}

/** Mọi trận đã có tỉ số, FPL trước. */
export function playedMatches({ results, confirmedResults = [] }: FootballScriptInput): SceneMatch[] {
  const league = results.map(fplMatch);
  const others = confirmedResults.map(confirmedMatch);

  return [...league, ...others];
}

/** Các cặp đấu có thật theo dữ liệu: đã đá hoặc sắp đá. */
export function knownPairs({ results, upcoming, confirmedResults = [] }: FootballScriptInput): string[] {
  const listed = [...results, ...upcoming, ...confirmedResults];

  return listed.map((match) => pairKey(sidesOf(match)));
}

function meets({ sentence, left, right }: { sentence: string; left: TeamSpan; right: TeamSpan }): boolean {
  const between = sentence.slice(left.end, right.start);
  const near = between.length <= MEETING_GAP_CHARS;

  return near && MEETING_PATTERN.test(between);
}

function sentencePairs(sentence: string): string[] {
  const spans = locateFootballTeams({ text: sentence });
  const couples = spans.slice(1).map((right, at) => ({ sentence, left: spans[at], right }));
  const met = couples.filter(meets);

  return met.map(({ left, right }) => pairKey([left.team, right.team]));
}

/** Các cặp mà lời đọc nói rõ là gặp nhau. */
export function statedPairs(text: string): string[] {
  const sentences = narrationSentences(text);
  const pairs = sentences.flatMap(sentencePairs);

  return pairs;
}

/**
 * Đội được vẽ áo: hai đội khi đúng là một cặp đấu, còn lại chỉ đội chính.
 * @param request - các đội ứng viên (đội chính đứng đầu) và các cặp có thật
 */
export function billedTeams({ teams, pairs }: { teams: string[]; pairs: readonly string[] }): string[] {
  const main = teams.at(0);
  if (main === undefined) {
    return [];
  }

  const others = teams.slice(1);
  const rival = others.find((team) => pairs.includes(pairKey([main, team])));

  return rival === undefined ? [main] : [main, rival];
}

/** Các trận mà tin này kể: cả hai đội đều có trong tít hoặc lời đoạn, xếp theo thứ tự được nhắc. */
export function storyMatches({ text, matches }: { text: string; matches: SceneMatch[] }): SceneMatch[] {
  const spoken = detectFootballTeams(text);
  const told = matches.filter((match) => match.teams?.every((team) => spoken.includes(team)));
  const firstMention = ({ teams = [] }: SceneMatch) => {
    const places = teams.map((team) => spoken.indexOf(team));
    const first = Math.min(...places);

    return first;
  };
  const ordered = told.toSorted((left, right) => firstMention(left) - firstMention(right));

  return ordered;
}

/** Trận mà câu đang đọc nói tới: nhiều đội khớp hơn thì thắng, không khớp đội nào thì không có. */
export function matchSpoken({ text, matches }: { text: string; matches: SceneMatch[] }): SceneMatch | undefined {
  const spoken = detectFootballTeams(text);
  const hits = ({ teams = [] }: SceneMatch) => teams.filter((team) => spoken.includes(team)).length;
  const touched = matches.filter((match) => hits(match) > 0);
  const [best] = touched.toSorted((left, right) => hits(right) - hits(left));

  return best;
}
