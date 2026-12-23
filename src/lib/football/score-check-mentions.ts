import {
  FOUR_ALIAS, HARD_UNITS, NOT_SCORE_AFTER_WORDS, NOT_SCORE_BEFORE, NUMBER_WORDS, SCORE_CONTEXT_WORDS, SOFT_UNITS,
} from "./constants/score-check.constant";
import { wordPattern } from "./feed-text";
import { detectFootballTeams } from "./teams";

/** Một tỉ số đọc được trong câu: vị trí và hai con số theo thứ tự viết. */
export interface ScoreMention {
  start: number;
  end: number;
  goals: [number, number];
}

interface PairCandidate {
  left: string;
  separator: string;
  right: string;
  lead: string;
  rest: string;
  teams: number;
}

const ALL_MATCHES = "giu";
const IGNORE_CASE = "iu";
const MONTHS_PER_YEAR = 12;
const [ZERO_WORD, , , , , FIVE_WORD] = NUMBER_WORDS;
const TEN_WORD = NUMBER_WORDS[NUMBER_WORDS.length - 1];
const SPOKEN_NUMBERS = [...NUMBER_WORDS, FOUR_ALIAS];
const NUMBER = `(\\d{1,2}|${SPOKEN_NUMBERS.join("|")})`;
const CONTEXT = SCORE_CONTEXT_WORDS.join("|");
const SEPARATOR = `(\\s?[-:]\\s?|\\s+/\\s+|\\s+đến\\s+|\\s+)`;
const PAIR_SOURCE = `(?<![\\p{L}\\p{N}/]|\\p{N}[.,]|\\p{N}\\s?-)${NUMBER}${SEPARATOR}(?=${NUMBER}(?![\\p{L}\\p{N}/]|\\s?-\\s?\\p{N}|[.,]\\p{N}))`;
const LEVEL_SOURCE = `(?<![\\p{L}\\p{N}]|-)${NUMBER}\\s+đều(?!\\p{L})`;
const CLEAN_SHEET_SOURCE = `(?<![\\p{L}\\p{N}])${NUMBER}\\s+bàn\\s+(?:không(?:\\s+gỡ)?|trắng)(?!\\p{L})`;
const GOALS_FOR_SOURCE = `(?<![\\p{L}\\p{N}])${NUMBER}\\s+bàn\\s+cho\\s+${NUMBER}(?![\\p{L}\\p{N}])`;
const PAIR = new RegExp(PAIR_SOURCE, ALL_MATCHES);
const LEVEL = new RegExp(LEVEL_SOURCE, ALL_MATCHES);
const CLEAN_SHEET = new RegExp(CLEAN_SHEET_SOURCE, ALL_MATCHES);
const GOALS_FOR = new RegExp(GOALS_FOR_SOURCE, ALL_MATCHES);
const GOALLESS = /(?<!\p{L})(?:hòa|hoà)\s+(?:trắng|không\s+bàn\s+thắng)(?!\p{L})/giu;
const SCORE_LABEL = /(?:tỷ|tỉ) số(?: là)?\s*$/iu;
const SCORE_CONTEXT = wordPattern(SCORE_CONTEXT_WORDS);
const AFTER_NUMBER = /(?:một|hai|ba|bốn|sáu|bảy|tám|chín|mười|nhiều|hơn|vài|mấy|suốt|trong|sau|\d)\s+$/iu;

function endingWith(words: readonly string[]): RegExp {
  const source = `(?<![\\p{L}\\p{N}])(?:${words.join("|")})\\s*$`;

  return new RegExp(source, IGNORE_CASE);
}

function startingWith(words: readonly string[]): RegExp {
  const source = `^\\s*(?:${words.join("|")})(?!\\p{L})`;

  return new RegExp(source, IGNORE_CASE);
}

const EXCLUDING_BEFORE = endingWith(NOT_SCORE_BEFORE);
const EXCLUDING_AFTER = startingWith(NOT_SCORE_AFTER_WORDS);
const HARD_UNIT_AFTER = startingWith(HARD_UNITS);
const SOFT_UNIT_AFTER = startingWith(SOFT_UNITS);
const LEVEL_CONTEXT_SOURCE = `(?:${CONTEXT})(?!\\p{L})[^,.]{0,40}$`;
const LEVEL_CONTEXT = new RegExp(LEVEL_CONTEXT_SOURCE, IGNORE_CASE);

/** Giá trị của một chữ số viết bằng chữ hoặc bằng số. */
export function spokenNumber(token: string): number {
  const lowered = token.toLowerCase();
  if (lowered === FOUR_ALIAS) {
    return NUMBER_WORDS.indexOf("bốn");
  }

  const word = NUMBER_WORDS.indexOf(lowered);

  return word >= 0 ? word : Number(token);
}

function isDate({ left, separator, right }: PairCandidate): boolean {
  const twoDigit = left.length === 2 && right.length === 2;

  return separator.trim() === "-" && twoDigit && Number(right) <= MONTHS_PER_YEAR;
}

function countsSomething({ left, right, rest, teams, lead }: PairCandidate): boolean {
  const ascending = spokenNumber(right) > spokenNumber(left);
  if (ascending && HARD_UNIT_AFTER.test(rest)) {
    return true;
  }

  const hasMatch = teams >= 2 || SCORE_CONTEXT.test(lead);

  return !hasMatch && SOFT_UNIT_AFTER.test(rest);
}

function isDigitScore(candidate: PairCandidate): boolean {
  const { left, separator, right, lead, rest, teams } = candidate;
  const mark = separator.trim();
  const clock = mark === ":" && (left.length > 1 || right.length > 1);
  const spaced = mark === "" && !SCORE_LABEL.test(lead);
  const loose = ["/", "đến"].includes(mark) && (teams < 2 || SOFT_UNIT_AFTER.test(rest));
  const otherNotation = [clock, spaced, loose, isDate(candidate)].some(Boolean);
  if (otherNotation || EXCLUDING_BEFORE.test(lead)) {
    return false;
  }

  return !countsSomething(candidate);
}

function isWordCount({ left, right, lead }: PairCandidate): boolean {
  const first = left.toLowerCase();
  const second = right.toLowerCase();
  const yearCount = second === FIVE_WORD && !SCORE_LABEL.test(lead);
  const yearsSpan = first === FIVE_WORD && second === ZERO_WORD && AFTER_NUMBER.test(lead);
  const tenCount = first === TEN_WORD && second !== ZERO_WORD;

  return [yearCount, yearsSpan, tenCount].some(Boolean);
}

function isWordScore(candidate: PairCandidate): boolean {
  const { separator, lead, rest, teams } = candidate;
  const excluded = EXCLUDING_BEFORE.test(lead) || EXCLUDING_AFTER.test(rest);
  if (excluded || isWordCount(candidate)) {
    return false;
  }

  const marked = separator.trim() !== "";

  return marked || SCORE_CONTEXT.test(lead) || teams >= 2;
}

function pairMention({ match, sentence, teams }: { match: RegExpExecArray; sentence: string; teams: number }): ScoreMention[] {
  const [head, left, separator, right] = match;
  const end = match.index + head.length + right.length;
  const lead = sentence.slice(0, match.index);
  const rest = sentence.slice(end);
  const candidate = { left, separator, right, lead, rest, teams };
  const wordy = !/\d/.test(left) && !/\d/.test(right);
  const scored = wordy ? isWordScore(candidate) : isDigitScore(candidate);
  const goals: [number, number] = [spokenNumber(left), spokenNumber(right)];

  return scored ? [{ start: match.index, end, goals }] : [];
}

function pairMentions(sentence: string): ScoreMention[] {
  const teams = detectFootballTeams(sentence).length;
  const matches = [...sentence.matchAll(PAIR)];
  const readPair = (match: RegExpExecArray) => pairMention({ match, sentence, teams });

  return matches.flatMap(readPair);
}

function isLevelScore({ match, sentence }: { match: RegExpExecArray; sentence: string }): boolean {
  const lead = sentence.slice(0, match.index);
  const rest = sentence.slice(match.index + match[0].length);
  const closes = /^\s*(?:$|[.,!?…])/u.test(rest);
  const pairedTeams = closes && detectFootballTeams(sentence).length >= 2;

  return !EXCLUDING_BEFORE.test(lead) && (LEVEL_CONTEXT.test(lead) || pairedTeams);
}

function spanOf({ match, goals }: { match: RegExpExecArray; goals: [number, number] }): ScoreMention {
  const end = match.index + match[0].length;

  return { start: match.index, end, goals };
}

function levelMention(match: RegExpExecArray): ScoreMention {
  const goals = spokenNumber(match[1]);

  return spanOf({ match, goals: [goals, goals] });
}

function cleanSheetMention(match: RegExpExecArray): ScoreMention {
  const scored = spokenNumber(match[1]);

  return spanOf({ match, goals: [scored, 0] });
}

function goalsForMention(match: RegExpExecArray): ScoreMention {
  const goals: [number, number] = [spokenNumber(match[1]), spokenNumber(match[2])];

  return spanOf({ match, goals });
}

function goallessMention(match: RegExpExecArray): ScoreMention {
  const end = match.index + match[0].length;

  return { start: end, end, goals: [0, 0] };
}

/** Mọi tỉ số trong một câu, dạng số hay chữ, theo thứ tự xuất hiện. */
export function scoreMentions(sentence: string): ScoreMention[] {
  const levels = [...sentence.matchAll(LEVEL)].filter((match) => isLevelScore({ match, sentence }));
  const cleanSheets = [...sentence.matchAll(CLEAN_SHEET)].map(cleanSheetMention);
  const goalsFor = [...sentence.matchAll(GOALS_FOR)].map(goalsForMention);
  const goalless = [...sentence.matchAll(GOALLESS)].map(goallessMention);
  const mentions = [...pairMentions(sentence), ...levels.map(levelMention), ...cleanSheets, ...goalsFor, ...goalless];

  return mentions.toSorted((left, right) => left.start - right.start);
}
