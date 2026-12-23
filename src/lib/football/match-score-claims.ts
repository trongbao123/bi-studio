import {
  AT_HOME_TO, COMPETITIONS, HOME_CUES, LEVEL_SCORE, MAX_MATCH_GOALS, NOT_SUBJECT, OTHER_SQUAD, PREVIEW_TITLE, QUOTED_AGENCY, SCORE_CITY_ALIASES,
  SCORE_LEAD_CHARS, SHOOTOUT, SHOOTOUT_AFTER, SHOOTOUT_BEFORE, SUBJECT_BEFORE, SUBJECT_LATER, SUBJECT_LATER_LEAD, UNUSABLE_SENTENCE, WOMEN_MATCH,
} from "./constants/match-scores.constant";
import { ScoreShape } from "./enums/ScoreShape.enum";
import type { ScorePattern } from "./interfaces/score-pattern.interface";
import { sentenceDay } from "./match-score-day";
import { SCORE_PATTERNS } from "./match-score-patterns";
import type { IdentifiedArticle } from "./stories";
import { locateFootballTeams } from "./teams";

/** Số bàn hoặc số quả luân lưu của từng đội, khoá là mã đội. */
export type GoalsByTeam = Readonly<Record<string, number>>;

/** Một lần một bài nêu tỉ số của hai đội. */
export interface ScoreClaim {
  /** Hai mã đội xếp theo chữ cái, nối bằng `+`. */
  pair: string;
  /** Số bàn từng đội. */
  goals: GoalsByTeam;
  /** Loạt luân lưu nếu câu nêu rõ. */
  shootout: GoalsByTeam | null;
  /** Ngày đá câu đó nêu, `null` khi câu không nói. */
  day: number | null;
  /** Đội nhà theo manh mối trong câu. */
  homes: string[];
  /** Tên giải, rỗng khi bài không nói. */
  competition: string;
  /** Phần đầu bài nhắc cả hai đội, tức bài viết về cặp này. */
  aboutPair: boolean;
  /** Hãng tin được dẫn, không có thì tên báo. */
  sourceKey: string;
  /** Câu gốc, để nhận ra hai bài chép nhau. */
  sentence: string;
  /** Bài nêu tỉ số. */
  article: IdentifiedArticle;
}

interface Masked {
  text: string;
  teams: string[];
}

interface Found {
  shape: ScoreShape;
  first: string;
  second: string;
  left: number;
  right: number;
  start: number;
  end: number;
}

interface Scored {
  goals: GoalsByTeam;
  shootout: GoalsByTeam | null;
}

function maskTeams(sentence: string): Masked {
  const spans = locateFootballTeams({ text: sentence, extra: SCORE_CITY_ALIASES });
  const teams = spans.map((span) => span.team);
  const masked = spans.reduceRight((rest, { start, end }, index) => `${rest.slice(0, start)}§${index}${rest.slice(end)}`, sentence);
  const text = masked.replace(/§(\d+)\s*\(§(\d+)\)/g, (match: string, ...[outer, inner]: string[]) => collapseRepeat({ match, outer, inner, teams }));

  return { text, teams };
}

function collapseRepeat({ match, outer, inner, teams }: { match: string; outer: string; inner: string; teams: string[] }): string {
  const repeated = teams[Number(outer)] === teams[Number(inner)];
  const single = `§${outer}`;

  return repeated ? single : match;
}

function laterSubject({ before, after }: { before: string; after: string }): string | undefined {
  if (!SUBJECT_LATER_LEAD.test(before)) {
    return undefined;
  }

  const named = SUBJECT_LATER.exec(after)?.[1];

  return named;
}

function subjectOf({ text, start, end }: { text: string; start: number; end: number }): string | undefined {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const direct = SUBJECT_BEFORE.exec(before);
  if (!direct) {
    return laterSubject({ before, after });
  }

  const leading = before.slice(0, direct.index);
  const [, index] = direct;
  const subject = NOT_SUBJECT.test(leading) ? undefined : index;

  return subject;
}

function toFound({ match, pattern, masked }: { match: RegExpExecArray; pattern: ScorePattern; masked: Masked }): Found[] {
  const { text, teams } = masked;
  const groups = match.groups ?? {};
  const start = match.index;
  const end = start + match[0].length;
  const subject = groups.a ?? subjectOf({ text, start, end });
  const first = teams[Number(subject ?? Number.NaN)];
  const second = teams[Number(groups.b)];
  const unpaired = !first || !second || first === second;
  if (unpaired) {
    return [];
  }

  const left = Number(groups.left);
  const right = Number(groups.right);

  return [{ shape: pattern.shape, first, second, left, right, start, end }];
}

function patternScores({ pattern, masked }: { pattern: ScorePattern; masked: Masked }): Found[] {
  const expression = new RegExp(pattern.source, "giu");
  const matches = [...masked.text.matchAll(expression)];

  return matches.flatMap((match) => toFound({ match, pattern, masked }));
}

function findScores(masked: Masked): Found[] {
  return SCORE_PATTERNS.flatMap((pattern) => patternScores({ pattern, masked }));
}

function goalsByShape({ first, second, left, right }: Found): Record<ScoreShape, GoalsByTeam | null> {
  const high = Math.max(left, right);
  const low = Math.min(left, right);
  const level = left === right;
  const listed = { [first]: left, [second]: right };
  const drawn = level ? listed : null;
  const won = level ? null : { [first]: high, [second]: low };
  const lost = level ? null : { [first]: low, [second]: high };
  const byShape = { [ScoreShape.LINE]: listed, [ScoreShape.DRAW]: drawn, [ScoreShape.WIN]: won, [ScoreShape.LOSE]: lost };

  return byShape;
}

function goalsFor(found: Found): GoalsByTeam | null {
  const impossible = Math.max(found.left, found.right) > MAX_MATCH_GOALS;
  const goals = goalsByShape(found)[found.shape];

  return impossible ? null : goals;
}

function shootoutScore({ found, text, goals }: { found: Found; text: string; goals: GoalsByTeam }): Scored | null {
  const span = text.slice(found.start, found.end);
  const scoreText = new RegExp(String.raw`${found.left}\s?[-–]\s?${found.right}`, "u");
  const at = found.start + span.search(scoreText);
  const before = text.slice(0, at);
  const after = text.slice(at).replace(scoreText, "");
  const adjacent = SHOOTOUT_AFTER.test(after) || SHOOTOUT_BEFORE.test(before);
  const level = LEVEL_SCORE.exec(text)?.[1];
  const unclear = !adjacent || level === undefined;
  if (unclear) {
    return null;
  }

  const drawn = Number(level);
  const drawnGoals = { [found.first]: drawn, [found.second]: drawn };

  return { goals: drawnGoals, shootout: goals };
}

function scored({ found, text }: { found: Found; text: string }): Scored | null {
  const goals = goalsFor(found);
  if (!goals) {
    return null;
  }

  const isDraw = found.left === found.right;
  const plain = !SHOOTOUT.test(text) || isDraw;

  return plain ? { goals, shootout: null } : shootoutScore({ found, text, goals });
}

function homeCues({ found, masked }: { found: Found; masked: Masked }): string[] {
  const { text, teams } = masked;
  const pair = [found.first, found.second];
  const cues = [...HOME_CUES, AT_HOME_TO];
  const cued = cues.map((cue) => cue.exec(text)?.[1]);
  const named = cued.flatMap((index) => (index === undefined ? [] : [teams[Number(index)]]));
  const listed = found.shape === ScoreShape.LINE ? [found.first] : [];
  const homes = [...listed, ...named];

  return homes.filter((team) => pair.includes(team));
}

function competitionIn(text: string): string {
  const known = COMPETITIONS.find(([pattern]) => pattern.test(text));
  const name = known?.[1] ?? "";

  return name;
}

function sentencesOf({ title, summary, body = "" }: IdentifiedArticle): string[] {
  const prose = [summary, body].flatMap((text) => text.split(/(?<=[.!?…])\s+(?=[\p{Lu}\p{N}"“'‘(])/u));
  const sentences = new Set([title, ...prose]);

  return [...sentences];
}

function leadOf({ title, summary, body = "" }: IdentifiedArticle): string {
  const opening = body.slice(0, SCORE_LEAD_CHARS);
  const lead = `${title} . ${summary} . ${opening}`;

  return lead;
}

function isOtherMatchArticle(article: IdentifiedArticle): boolean {
  const { title, summary, body = "" } = article;
  const whole = `${title} . ${summary} . ${body}`;
  const lead = leadOf(article);
  const otherSquad = WOMEN_MATCH.test(whole) || OTHER_SQUAD.test(lead);
  const rejected = otherSquad || PREVIEW_TITLE.test(title);

  return rejected;
}

function isUsable(sentence: string): boolean {
  const blocked = UNUSABLE_SENTENCE.some((pattern) => pattern.test(sentence));
  const otherSquad = OTHER_SQUAD.test(sentence);

  return !blocked && !otherSquad;
}

interface ArticleContext {
  lead: string;
  leadTeams: Set<string>;
  sourceKey: string;
}

function contextOf(article: IdentifiedArticle): ArticleContext {
  const lead = leadOf(article);
  const spans = locateFootballTeams({ text: lead, extra: SCORE_CITY_ALIASES });
  const teams = spans.map((span) => span.team);
  const leadTeams = new Set(teams);
  const sourceKey = sourceKeyOf(article);

  return { lead, leadTeams, sourceKey };
}

function sourceKeyOf({ summary, body = "", outlet }: IdentifiedArticle): string {
  const credited = `${summary} . ${body}`;
  const agency = QUOTED_AGENCY.exec(credited)?.[1];
  const named = agency ?? outlet;

  return named.toLowerCase();
}

interface SentenceRequest {
  sentence: string;
  article: IdentifiedArticle;
  context: ArticleContext;
}

interface FoundRequest extends SentenceRequest {
  found: Found;
  masked: Masked;
  day: number | null;
}

function competitionOf({ sentence, lead }: { sentence: string; lead: string }): string {
  const stated = competitionIn(sentence);

  return stated || competitionIn(lead);
}

function claimOf({ found, masked, day, sentence, article, context }: FoundRequest): ScoreClaim[] {
  const tally = scored({ found, text: masked.text });
  if (!tally) {
    return [];
  }

  const { lead, leadTeams, sourceKey } = context;
  const names = [found.first, found.second].toSorted((left, right) => left.localeCompare(right));
  const pair = names.join("+");
  const homes = homeCues({ found, masked });
  const competition = competitionOf({ sentence, lead });
  const aboutPair = names.every((team) => leadTeams.has(team));

  return [{ ...tally, pair, day, homes, competition, aboutPair, sourceKey, sentence, article }];
}

function claimsInSentence({ sentence, article, context }: SentenceRequest): ScoreClaim[] {
  const { day, stale } = sentenceDay({ sentence, article });
  const rejected = stale || !isUsable(sentence);
  if (rejected) {
    return [];
  }

  const masked = maskTeams(sentence);
  const founds = findScores(masked);

  return founds.flatMap((found) => claimOf({ found, masked, day, sentence, article, context }));
}

/** Mọi tỉ số chung cuộc đọc chắc được từ chữ gốc của một bài đội một nam. */
export function scoreClaims(article: IdentifiedArticle): ScoreClaim[] {
  if (isOtherMatchArticle(article)) {
    return [];
  }

  const context = contextOf(article);
  const sentences = sentencesOf(article);

  return sentences.flatMap((sentence) => claimsInSentence({ sentence, article, context }));
}
