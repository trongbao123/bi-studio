import { DRAW_VERBS, GOAL_UNIT_WORDS, LOSS_VERBS, MODAL_WORDS, NUMBER_WORDS, WIN_VERBS } from "./constants/score-check.constant";
import { ScoreOutcome } from "./enums/ScoreOutcome.enum";
import { wordPattern } from "./feed-text";
import { spokenNumber } from "./score-check-mentions";
import type { TeamMention } from "./score-check-teams";

/** Điều câu khẳng định về một đội. */
export interface VerbClaim {
  team: string;
  outcome: ScoreOutcome;
  negated: boolean;
  beforeScore: boolean;
}

/** Số bàn hoặc cách biệt câu nêu mà không nêu tỉ số. */
export interface GoalClaim {
  team: string | null;
  goals: number;
  margin: boolean;
}

interface Clause {
  scope: string;
  teams: TeamMention[];
  pair: string[];
  scoreAt: number;
}

interface VerbMatch {
  outcome: ScoreOutcome;
  start: number;
  end: number;
}

type Subject = Pick<VerbClaim, "team" | "outcome">;

const ALL_MATCHES = "giu";
const VERBS: readonly { outcome: ScoreOutcome; words: readonly string[] }[] = [
  { outcome: ScoreOutcome.WIN, words: WIN_VERBS },
  { outcome: ScoreOutcome.LOSS, words: LOSS_VERBS },
  { outcome: ScoreOutcome.DRAW, words: DRAW_VERBS },
];
const NEGATION = /(?<!\p{L})(?:không|chưa|chẳng)\s+(?:thể\s+)?$/iu;
const PASSIVE = /(?<!\p{L})bị(?!\p{L})/iu;
const MODAL_SOURCE = `(?<!\\p{L})(?:${MODAL_WORDS.join("|")})\\s+$`;
const MODAL = new RegExp(MODAL_SOURCE, "iu");
const OPPONENT_MARK = /^\s*(?:[\p{L}\p{N}:-]+\s+){0,3}?trước\s+$/iu;
const OWNER_MARK = /^\s*(?:[\p{L}\p{N}:-]+\s+){0,3}?của\s+$/iu;
const NUMBER = `(\\d{1,2}|${NUMBER_WORDS.join("|")})`;
const UNIT = `\\s+(?:${GOAL_UNIT_WORDS.join("|")})(?!\\p{L}|\\s+của)`;
const MARGIN_SOURCE = `(?<!\\p{L})cách biệt\\s+${NUMBER}${UNIT}`;
const SCORED_SOURCE = `(?<!\\p{L})(?:ghi|bằng)\\s+${NUMBER}${UNIT}`;
const WON_BY_SOURCE = `(?<!\\p{L})(?:thắng|hạ|đè bẹp|vùi dập)\\s+(?:(?!nhờ)[\\p{L}.]+\\s+){0,3}?${NUMBER}${UNIT}`;
const MARGIN = new RegExp(MARGIN_SOURCE, ALL_MATCHES);
const SCORED = new RegExp(SCORED_SOURCE, ALL_MATCHES);
const WON_BY = new RegExp(WON_BY_SOURCE, ALL_MATCHES);

function matchesOf({ scope, outcome, words }: { scope: string; outcome: ScoreOutcome; words: readonly string[] }): VerbMatch[] {
  const { source } = wordPattern(words);
  const pattern = new RegExp(source, ALL_MATCHES);
  const matches = [...scope.matchAll(pattern)];

  return matches.map((match) => ({ outcome, start: match.index, end: match.index + match[0].length }));
}

function verbMatches(scope: string): VerbMatch[] {
  return VERBS.flatMap(({ outcome, words }) => matchesOf({ scope, outcome, words }));
}

function markedTeam({ clause, verbEnd, mark }: { clause: Clause; verbEnd: number; mark: RegExp }): string | undefined {
  const { scope, teams } = clause;
  const following = teams.filter((mention) => mention.start >= verbEnd);
  const marked = following.find((mention) => mark.test(scope.slice(verbEnd, mention.start)));

  return marked?.team;
}

function subjectlessClaim({ verb, clause }: { verb: VerbMatch; clause: Clause }): Subject | null {
  const { pair } = clause;
  const owner = markedTeam({ clause, verbEnd: verb.end, mark: OWNER_MARK });
  if (owner && pair.includes(owner)) {
    return { team: owner, outcome: verb.outcome };
  }

  const opponent = markedTeam({ clause, verbEnd: verb.end, mark: OPPONENT_MARK });
  const team = pair.find((candidate) => candidate !== opponent);
  if (!opponent || !team) {
    return null;
  }

  return { team, outcome: verb.outcome };
}

function subjectClaim({ verb, clause }: { verb: VerbMatch; clause: Clause }): Subject | null {
  const { scope, teams, pair } = clause;
  const subject = teams.findLast((mention) => mention.end <= verb.start);
  if (!subject) {
    return subjectlessClaim({ verb, clause });
  }

  const object = teams.find((mention) => mention.start >= verb.end);
  const strangers = [subject, object].some((mention) => mention && !pair.includes(mention.team));
  if (strangers) {
    return null;
  }

  const between = scope.slice(subject.end, verb.start);
  const passive = verb.outcome === ScoreOutcome.WIN && PASSIVE.test(between);
  const outcome = passive ? ScoreOutcome.LOSS : verb.outcome;

  return { team: subject.team, outcome };
}

/** Khẳng định thắng, thua, hoà của từng động từ có chủ ngữ và tân ngữ đều thuộc cặp đang xét. */
export function verbClaims(clause: Clause): VerbClaim[] {
  const { scope, scoreAt } = clause;
  const claimOf = (verb: VerbMatch): VerbClaim[] => {
    const lead = scope.slice(0, verb.start);
    const claim = MODAL.test(lead) ? null : subjectClaim({ verb, clause });
    const negated = NEGATION.test(lead);

    return claim ? [{ ...claim, negated, beforeScore: verb.start < scoreAt }] : [];
  };

  return verbMatches(scope).flatMap(claimOf);
}

function goalClaim({ match, teams, margin }: { match: RegExpExecArray; teams: TeamMention[]; margin: boolean }): GoalClaim {
  const subject = teams.findLast((mention) => mention.end <= match.index);
  const team = subject?.team ?? null;

  return { team, goals: spokenNumber(match[1]), margin };
}

/** Số bàn một đội ghi và cách biệt được nêu bằng lời. */
export function goalClaims({ sentence, teams }: { sentence: string; teams: TeamMention[] }): GoalClaim[] {
  const margins = [...sentence.matchAll(MARGIN)].map((match) => goalClaim({ match, teams, margin: true }));
  const scored = [...sentence.matchAll(SCORED), ...sentence.matchAll(WON_BY)];
  const counted = scored.map((match) => goalClaim({ match, teams, margin: false }));
  const attributed = counted.filter((claim) => claim.team !== null);

  return [...margins, ...attributed];
}
