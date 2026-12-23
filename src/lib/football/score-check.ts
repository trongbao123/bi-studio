import type { FactIssue } from "../story/history-types";
import { DRAW_VERBS, LOSS_VERBS, WIN_VERBS } from "./constants/score-check.constant";
import { ScoreOutcome } from "./enums/ScoreOutcome.enum";
import { wordPattern } from "./feed-text";
import type { PremierLeagueResult } from "./fixtures";
import { scoreMentions, type ScoreMention } from "./score-check-mentions";
import { detectFootballTeams } from "./teams";

interface Claim {
  team: string;
  outcome: ScoreOutcome;
  beforeScore: boolean;
}

interface Sides {
  first: string;
  second: string;
  goals: Map<string, number>;
}

interface VerbAt {
  scope: string;
  index: number;
  outcome: ScoreOutcome;
  scoreAt: number;
}

interface ScoreScope {
  sentence: string;
  mentions: ScoreMention[];
  position: number;
  results: readonly PremierLeagueResult[];
}

const SENTENCE_BREAK = /(?<=[.!?…]["”']?)(?<!\p{Lu}\.\p{Lu}\.)\s+(?=["“'(]?[\p{Lu}\p{N}])|\n+|(?<=;)\s*/u;
const CLAUSE_END = /[,;:]/;
const PASSIVE = /(?<!\p{L})bị(?!\p{L})/iu;
const WINNER_MARK = /(?<!\p{L})(?:cho|nghiêng về)\s+$/iu;
const OPPONENT_MARK = /(?<!\p{L})trước\s+$/iu;
const TEAM_NAME_WORDS = 3;
const VERBS: readonly { outcome: ScoreOutcome; words: readonly string[] }[] = [
  { outcome: ScoreOutcome.WIN, words: WIN_VERBS },
  { outcome: ScoreOutcome.LOSS, words: LOSS_VERBS },
  { outcome: ScoreOutcome.DRAW, words: DRAW_VERBS },
];

function lastTeam(text: string): { team: string; tail: string } | null {
  const starts = [...text.matchAll(/\S+/g)].map((match) => match.index).toReversed();
  for (const start of starts) {
    const tail = text.slice(start);
    const [team] = detectFootballTeams(tail);
    if (team) {
      return { team, tail };
    }
  }

  return null;
}

function markedTeam({ scope, mark }: { scope: string; mark: RegExp }): string | undefined {
  const starts = [...scope.matchAll(/\S+/g)].map((match) => match.index);
  for (const start of starts) {
    const nextWords = scope.slice(start).split(/\s+/).slice(0, TEAM_NAME_WORDS);
    const opening = nextWords.join(" ");
    const [team] = detectFootballTeams(opening);
    const lead = scope.slice(0, start);
    if (team && mark.test(lead)) {
      return team;
    }
  }

  return undefined;
}

function verbClaim({ scope, index, outcome, scoreAt }: VerbAt): Claim {
  const beforeScore = index < scoreAt;
  const preceding = scope.slice(0, index);
  const subject = lastTeam(preceding);
  if (!subject) {
    const [first, second] = detectFootballTeams(scope);
    const opponent = markedTeam({ scope, mark: OPPONENT_MARK });
    const team = opponent === first ? second : first;

    return { team, outcome, beforeScore };
  }

  const passive = outcome === ScoreOutcome.WIN && PASSIVE.test(subject.tail);
  const actual = passive ? ScoreOutcome.LOSS : outcome;

  return { team: subject.team, outcome: actual, beforeScore };
}

function verbClaims({ scope, scoreAt, outcome, words }: Omit<VerbAt, "index"> & { words: readonly string[] }): Claim[] {
  const { source } = wordPattern(words);
  const pattern = new RegExp(source, "giu");
  const toClaim = (match: RegExpExecArray) => verbClaim({ scope, index: match.index, outcome, scoreAt });

  return [...scope.matchAll(pattern)].map(toClaim);
}

function claimsIn({ scope, scoreAt }: { scope: string; scoreAt: number }): Claim[] {
  const claims = VERBS.flatMap(({ outcome, words }) => verbClaims({ scope, scoreAt, outcome, words }));
  const winner = markedTeam({ scope, mark: WINNER_MARK });
  const favoured = winner ? [{ team: winner, outcome: ScoreOutcome.WIN, beforeScore: false }] : [];
  const decisive = [...claims, ...favoured].filter((claim) => claim.outcome !== ScoreOutcome.DRAW);

  return decisive.length > 0 ? decisive : claims;
}

function claimHolds({ claim, sides }: { claim: Claim; sides: Sides }): boolean {
  const { first, second, goals } = sides;
  const rival = claim.team === first ? second : first;
  const own = goals.get(claim.team);
  const other = goals.get(rival);
  const known = own !== undefined && other !== undefined;
  if (!known) {
    return false;
  }
  if (claim.outcome === ScoreOutcome.DRAW) {
    return own === other;
  }

  return claim.outcome === ScoreOutcome.WIN ? own > other : own < other;
}

function numbersMatch({ stated, claims, sides }: { stated: [number, number]; claims: Claim[]; sides: Sides }): boolean {
  const { first, second, goals } = sides;
  const [firstGoals, secondGoals] = [goals.get(first), goals.get(second)];
  const [left, right] = stated;
  const inOrder = firstGoals === left && secondGoals === right;
  const reversed = firstGoals === right && secondGoals === left;
  const decisive = claims.filter((claim) => claim.outcome !== ScoreOutcome.DRAW);
  if (decisive.length === 0) {
    return inOrder;
  }

  const announcesWin = decisive.some((claim) => claim.beforeScore && claim.outcome === ScoreOutcome.WIN);
  const winnerSecond = announcesWin && left <= right;

  return !winnerSecond && (inOrder || reversed);
}

function sidesOf({ scope, results }: { scope: string; results: readonly PremierLeagueResult[] }): Sides[] {
  const teams = detectFootballTeams(scope);
  if (teams.length !== 2) {
    return [];
  }

  const [first, second] = teams;

  const toSides = ({ home, away, homeScore, awayScore }: PremierLeagueResult): Sides[] => {
    const [homeTeam] = detectFootballTeams(home);
    const [awayTeam] = detectFootballTeams(away);
    const samePair = teams.includes(homeTeam) && teams.includes(awayTeam);
    const goals = new Map([[homeTeam, homeScore], [awayTeam, awayScore]]);

    return samePair ? [{ first, second, goals }] : [];
  };

  return results.flatMap(toSides);
}

function scopeBounds({ sentence, mentions, position }: Omit<ScoreScope, "results">): { from: number; until: number } {
  if (detectFootballTeams(sentence).length === 2) {
    return { from: 0, until: sentence.length };
  }

  const previous = mentions[position - 1];
  const next = mentions[position + 1];
  const { end } = mentions[position];
  const clause = sentence.slice(end).search(CLAUSE_END);
  const clauseEnd = clause < 0 ? sentence.length : end + clause;
  const from = previous ? previous.end : 0;
  const until = next ? Math.min(next.start, clauseEnd) : clauseEnd;

  return { from, until };
}

function mentionSupported({ sentence, mentions, position, results }: ScoreScope): boolean {
  const mention = mentions[position];
  const { from, until } = scopeBounds({ sentence, mentions, position });
  const scope = sentence.slice(from, until);
  const claims = claimsIn({ scope, scoreAt: mention.start - from });
  const matches = (sides: Sides) =>
    numbersMatch({ stated: mention.goals, claims, sides }) && claims.every((claim) => claimHolds({ claim, sides }));

  return sidesOf({ scope, results }).some(matches);
}

function unsupported({ sentence, results }: { sentence: string; results: readonly PremierLeagueResult[] }): boolean {
  const normalized = sentence.normalize("NFC");
  const mentions = scoreMentions(normalized);

  return mentions.some((_mention, position) => !mentionSupported({ sentence: normalized, mentions, position, results }));
}

/**
 * Câu nêu tỉ số (số hoặc chữ) không khớp nguồn FPL cho đúng cặp đội và đúng chiều.
 *
 * @remarks Cố ý chặt: câu có tỉ số phải tự nêu đủ hai đội, nếu không là lỗi và câu bị viết lại hoặc xoá.
 */
export function scoreIssues({ text, results }: { text: string; results: readonly PremierLeagueResult[] }): FactIssue[] {
  const sentences = text.split(SENTENCE_BREAK).map((sentence) => sentence.trim());
  const wrong = sentences.filter((sentence) => unsupported({ sentence, results }));
  const note = "Tỉ số không khớp kết quả FPL cho đúng cặp đội và đúng chiều. Câu có tỉ số phải nêu đủ tên hai đội, đúng như danh sách kết quả.";

  return wrong.map((quote) => ({ quote, verdict: "mau-thuan" as const, note, fix: "" }));
}
