import type { FactIssue } from "../story/history-types";
import { UNVERIFIABLE_WORDS } from "./constants/score-check.constant";
import { ScoreOutcome } from "./enums/ScoreOutcome.enum";
import { wordPattern } from "./feed-text";
import type { PremierLeagueResult } from "./fixtures";
import { goalClaims, verbClaims, type GoalClaim, type VerbClaim } from "./score-check-claims";
import { scoreMentions, type ScoreMention } from "./score-check-mentions";
import { teamMentions, type TeamMention } from "./score-check-teams";

/** Phần của một kết quả mà việc đối chiếu cần; FPL và danh sách đã xác nhận đều dùng được. */
export type ScoreLine = Pick<PremierLeagueResult, "home" | "away" | "homeScore" | "awayScore">;

interface Sides {
  first: string;
  second: string;
  goals: Map<string, number>;
  result: ScoreLine;
}

interface Sentence {
  text: string;
  teams: TeamMention[];
  mentions: ScoreMention[];
  results: readonly ScoreLine[];
}

const SENTENCE_BREAK = /(?<=[.!?…]["”']?)(?<!\p{Lu}\.\p{Lu}\.)\s+(?=["“'(]?[\p{Lu}\p{N}])|\n+|(?<=;)\s*/u;
const DASHES = /[\u2010-\u2015\u2212]/g;
const UNVERIFIABLE = wordPattern(UNVERIFIABLE_WORDS);
const FUTURE_LEAD = /(?<!\p{L})(?:sẽ|tối mai|ngày mai)(?!\p{L})/iu;
const ADJACENT = /^\s*(?:(?:với|bằng)?\s*(?:tỷ|tỉ) số\s*)?$/iu;
const TROPHY_CLAIM = /(?<!\p{L})(?:đoạt|giành|nâng)(?:\s+được)?\s+(?:chiếc\s+)?(?:siêu\s+)?(?:cúp|danh hiệu)(?!\p{L})/iu;
const PURPOSE = /(?<!\p{L})để(?!\p{L})/iu;
const WISHFUL = /(?<!\p{L})(?:muốn|cần|hy vọng|sẽ|mong|có thể|nếu|quyết)(?!\p{L})/iu;
const CLOSE_PAIR = /^\s+(?:\p{Ll}+\s+){0,2}$/u;

function teamGoals({ result, team }: { result: ScoreLine; team: string }): number | undefined {
  const [homeTeam] = teamMentions(result.home);
  const [awayTeam] = teamMentions(result.away);

  if (homeTeam?.team === team) {
    return result.homeScore;
  }

  return awayTeam?.team === team ? result.awayScore : undefined;
}

function sidesOf({ pair, results }: { pair: string[]; results: readonly ScoreLine[] }): Sides[] {
  const [first, second] = pair;
  const toSides = (result: ScoreLine): Sides[] => {
    const firstGoals = teamGoals({ result, team: first });
    const secondGoals = teamGoals({ result, team: second });
    const played = firstGoals !== undefined && secondGoals !== undefined;
    if (!played) {
      return [];
    }

    const goals = new Map([[first, firstGoals], [second, secondGoals]]);

    return [{ first, second, goals, result }];
  };

  return results.flatMap(toSides);
}

function distinct(mentions: TeamMention[]): string[] {
  const names = mentions.map((mention) => mention.team);
  const unique = new Set(names);

  return [...unique];
}

function adjacentPair({ sentence, mention }: { sentence: Sentence; mention: ScoreMention }): string[] | null {
  const { text, teams } = sentence;
  const before = teams.findLast((team) => team.end <= mention.start);
  const after = teams.find((team) => team.start >= mention.end);
  const flanked = before !== undefined && after !== undefined && before.team !== after.team;
  if (!flanked) {
    return null;
  }

  const lead = text.slice(before.end, mention.start);
  const rest = text.slice(mention.end, after.start);
  const touching = ADJACENT.test(lead) && ADJACENT.test(rest);

  return touching ? [before.team, after.team] : null;
}

function pairOf({ sentence, mention }: { sentence: Sentence; mention: ScoreMention }): string[] {
  const touching = adjacentPair({ sentence, mention });
  if (touching) {
    return touching;
  }

  const { teams } = sentence;
  const preceding = teams.filter((team) => team.end <= mention.start).toReversed();
  const following = teams.filter((team) => team.start >= mention.end);
  const before = distinct(preceding);
  if (before.length >= 2) {
    return before.slice(0, 2).toReversed();
  }

  const merged = new Set([...before, ...distinct(following)]);

  return [...merged].slice(0, 2);
}

function claimHolds({ claim, sides }: { claim: VerbClaim; sides: Sides }): boolean {
  const { first, second, goals } = sides;
  const rival = claim.team === first ? second : first;
  const own = goals.get(claim.team) ?? 0;
  const other = goals.get(rival) ?? 0;
  const outcomes: Record<ScoreOutcome, boolean> = {
    [ScoreOutcome.WIN]: own > other,
    [ScoreOutcome.LOSS]: own < other,
    [ScoreOutcome.DRAW]: own === other,
  };

  return outcomes[claim.outcome] !== claim.negated;
}

function numbersMatch({ stated, claims, sides }: { stated: [number, number]; claims: VerbClaim[]; sides: Sides }): boolean {
  const { first, second, goals } = sides;
  const [firstGoals, secondGoals] = [goals.get(first), goals.get(second)];
  const [left, right] = stated;
  const inOrder = firstGoals === left && secondGoals === right;
  const reversed = firstGoals === right && secondGoals === left;
  const decisive = claims.filter((claim) => claim.outcome !== ScoreOutcome.DRAW && !claim.negated);
  if (decisive.length === 0) {
    return inOrder;
  }

  const announcesWin = decisive.some((claim) => claim.beforeScore && claim.outcome === ScoreOutcome.WIN);
  const winnerSecond = announcesWin && left <= right;

  return !winnerSecond && (inOrder || reversed);
}

function teamsWithin({ teams, from, until }: { teams: TeamMention[]; from: number; until: number }): TeamMention[] {
  const inside = teams.filter((team) => team.start >= from && team.end <= until);

  return inside.map(({ team, start, end }) => ({ team, start: start - from, end: end - from }));
}

function scoreSupported({ sentence, position }: { sentence: Sentence; position: number }): boolean {
  const { text, mentions, results } = sentence;
  const mention = mentions[position];
  const pair = pairOf({ sentence, mention });
  if (pair.length < 2) {
    return false;
  }

  const previous = mentions[position - 1];
  const next = mentions[position + 1];
  const from = previous ? previous.end : 0;
  const until = next ? next.start : text.length;
  const scope = text.slice(from, until);
  const teams = teamsWithin({ teams: sentence.teams, from, until });
  const claims = verbClaims({ scope, teams, pair, scoreAt: mention.start - from });
  const matches = (sides: Sides) =>
    numbersMatch({ stated: mention.goals, claims, sides }) && claims.every((claim) => claimHolds({ claim, sides }));

  return sidesOf({ pair, results }).some(matches);
}

function goalSupported({ claim, sentence }: { claim: GoalClaim; sentence: Sentence }): boolean {
  const { teams, results } = sentence;
  const names = distinct(teams);
  const subject = claim.team ?? names[0];
  const rival = names.find((name) => name !== subject);
  const confirms = (result: ScoreLine) => {
    const own = teamGoals({ result, team: subject });
    const strangers = rival !== undefined && teamGoals({ result, team: rival }) === undefined;
    if (own === undefined || strangers) {
      return false;
    }

    const margin = Math.abs(result.homeScore - result.awayScore);
    const stated = claim.margin ? margin : own;

    return stated === claim.goals;
  };

  return results.some(confirms);
}

function directionSupported(sentence: Sentence): boolean {
  const { text, teams, results } = sentence;
  const pairs = teams.slice(1).map((object, index) => ({ subject: teams[index], object }));
  const holds = ({ subject, object }: (typeof pairs)[number]) => {
    const between = text.slice(subject.end, object.start);
    if (!CLOSE_PAIR.test(between)) {
      return true;
    }

    const scope = text.slice(subject.start, object.end);
    const local = teamsWithin({ teams: [subject, object], from: subject.start, until: object.end });
    const pair = [subject.team, object.team];
    const claims = verbClaims({ scope, teams: local, pair, scoreAt: 0 });
    const known = sidesOf({ pair, results });
    const unchecked = known.length === 0 || FUTURE_LEAD.test(text.slice(0, subject.start));

    return unchecked || known.some((sides) => claims.every((claim) => claimHolds({ claim, sides })));
  };

  return pairs.every(holds);
}

function trophyHolds({ text, teams, results }: Sentence): boolean {
  const verb = TROPHY_CLAIM.exec(text);
  const before = verb ? teams.filter((team) => team.end <= verb.index) : [];
  const nearest = before.at(-1);
  if (!verb || !nearest) {
    return true;
  }

  const lead = text.slice(nearest.end, verb.index);
  const subject = PURPOSE.test(lead) ? before[0] : nearest;
  if (WISHFUL.test(text.slice(subject.end, verb.index))) {
    return true;
  }

  const rivals = distinct(teams).filter((team) => team !== subject.team);
  const lost = ({ goals, second }: Sides) => (goals.get(subject.team) ?? 0) < (goals.get(second) ?? 0);

  return !rivals.some((rival) => sidesOf({ pair: [subject.team, rival], results }).some(lost));
}

function unsupported(sentence: Sentence): boolean {
  const { text, teams, mentions } = sentence;
  const goals = goalClaims({ sentence: text, teams });
  if (mentions.length + goals.length === 0) {
    return !directionSupported(sentence) || !trophyHolds(sentence);
  }

  const first = mentions[0]?.start ?? text.length;
  const unverifiable = UNVERIFIABLE.test(text) || FUTURE_LEAD.test(text.slice(0, first));
  if (unverifiable) {
    return true;
  }

  const wrongScore = mentions.some((_mention, position) => !scoreSupported({ sentence, position }));

  return wrongScore || goals.some((claim) => !goalSupported({ claim, sentence }));
}

function parseSentence({ quote, results }: { quote: string; results: readonly ScoreLine[] }): Sentence {
  const text = quote.normalize("NFC").replace(DASHES, "-");
  const teams = teamMentions(text);
  const mentions = scoreMentions(text);

  return { text, teams, mentions, results };
}

function resultSentence(sentence: Sentence): string {
  const pair = distinct(sentence.teams);
  const [sides, extra] = pair.length === 2 ? sidesOf({ pair, results: sentence.results }) : [];
  const ambiguous = extra !== undefined || UNVERIFIABLE.test(sentence.text);
  if (!sides || ambiguous) {
    return "";
  }

  const { home, away, homeScore, awayScore } = sides.result;
  if (homeScore === awayScore) {
    return `${home} hòa ${away} ${homeScore}-${awayScore}.`;
  }

  const homeWon = homeScore > awayScore;
  const winner = homeWon ? home : away;
  const loser = homeWon ? away : home;
  const high = Math.max(homeScore, awayScore);
  const low = Math.min(homeScore, awayScore);

  return `${winner} thắng ${loser} ${high}-${low}.`;
}

/**
 * Câu nêu tỉ số, số bàn hoặc đội thắng không khớp danh sách kết quả cho đúng cặp đội và đúng chiều; `fix` là câu dựng từ danh sách đó nếu dựng được, rỗng thì nơi gọi phải hỏi lại.
 *
 * @remarks Cố ý chặt: tỉ số phải đứng cùng đủ hai đội có kết quả; hiệp một, luân lưu, mùa trước là không kiểm được.
 */
export function scoreIssues({ text, results }: { text: string; results: readonly ScoreLine[] }): FactIssue[] {
  const quotes = text.split(SENTENCE_BREAK).map((quote) => quote.trim());
  const sentences = quotes.map((quote) => ({ quote, sentence: parseSentence({ quote, results }) }));
  const wrong = sentences.filter(({ sentence }) => unsupported(sentence));
  const note = "Tỉ số hoặc kết quả không khớp danh sách kết quả cho đúng cặp đội và đúng chiều. Câu có tỉ số phải nêu đủ tên hai đội, đúng như danh sách kết quả.";

  return wrong.map(({ quote, sentence }) => ({ quote, verdict: "mau-thuan" as const, note, fix: resultSentence(sentence) }));
}
