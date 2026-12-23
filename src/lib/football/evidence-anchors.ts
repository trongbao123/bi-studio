import {
  APPROXIMATE_TOLERANCE, APPROXIMATORS, COUNTED_UNITS, ENGLISH_NUMBERS, GENERIC_CAPITALS, NAME_ALIASES, STARTER_WORDS,
} from "./constants/evidence.constant";
import { FOUR_ALIAS, NUMBER_WORDS } from "./constants/score-check.constant";
import { wordPattern } from "./feed-text";
import { detectFootballTeams, stripTeamNames } from "./teams";

/** Những thứ kiểm được trong một câu. */
export interface Anchors {
  /** Tên riêng ngoài tên đội. */
  names: string[];
  /** Mã đội. */
  teams: string[];
  /** Con số. */
  numbers: SpokenNumber[];
}

/** Một con số của câu. */
export interface SpokenNumber {
  /** Giá trị. */
  value: number;
  /** Câu nói ước chừng. */
  loose: boolean;
  /** Số là một phần của ngày tháng. */
  dated: boolean;
}

/** Chữ nguồn đã quy về tên, đội và số để so. */
export interface Corpus {
  /** Từ đã bỏ dấu. */
  words: Set<string>;
  /** Mã đội. */
  teams: Set<string>;
  /** Số trong bài. */
  numbers: number[];
  /** Số trong giờ đăng và ngày phát; chỉ chứng minh được con số ngày tháng. */
  dates: number[];
}

interface Token {
  text: string;
  initial: boolean;
}

interface Candidate {
  token: Token;
  known: Set<string>;
}

interface Placed {
  value: number;
  at: number;
}

const ALL_MATCHES = "giu";
const TOKEN = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu;
const CAPITAL = /^\p{Lu}/u;
const BREAK_BEFORE = /(?:^|[.!?…:;"“”])\s*$/u;
const MARKS = /\p{M}/gu;
const GROUPED = /(?<=\d)[.,](?=\d{3}(?!\d))/g;
const DECIMAL = /(?<=\d),(?=\d)/g;
const DIGITS = /\d+(?:\.\d+)?/g;
const DOTTED_DATE = /(\d{1,2})\.(\d{1,2})\.(\d{4})/g;
const [, ONE, ...COUNTING] = NUMBER_WORDS;
const SPOKEN = [...COUNTING, FOUR_ALIAS];
const SPOKEN_CHOICE = SPOKEN.join("|");
const ANY_CHOICE = [ONE, ...SPOKEN].join("|");
const UNITS = COUNTED_UNITS.join("|");
const WORD_COUNT_SOURCE = String.raw`(?<![\p{L}])(${SPOKEN_CHOICE})(?=\s+(?:${UNITS})(?!\p{L}))`;
const WORD_COUNT = new RegExp(WORD_COUNT_SOURCE, ALL_MATCHES);
const APPROXIMATE_SOURCE = String.raw`(?:${APPROXIMATORS.join("|")})\s+$`;
const APPROXIMATE = new RegExp(APPROXIMATE_SOURCE, "iu");
const ANY_WORD_SOURCE = String.raw`(?<![\p{L}])(?:${ANY_CHOICE})(?![\p{L}])`;
const ANY_WORD_NUMBER = new RegExp(ANY_WORD_SOURCE, ALL_MATCHES);
const ENGLISH_WORDS = Object.keys(ENGLISH_NUMBERS);
const ENGLISH_NUMBER = new RegExp(wordPattern(ENGLISH_WORDS), ALL_MATCHES);
const DATED = /(?:(?:ngày|tháng|năm)\s+(?:\d{1,2}(?:\/| và | đến ))?|\d{1,2}\/(?:\d{1,2}\/)?)$/iu;
const STAMP = /đăng \d{1,2}:\d{2} ngày \d{1,2}\/\d{1,2}/gu;

/** Bỏ dấu và hạ chữ thường, để tên viết hai kiểu vẫn khớp. */
export function folded(text: string): string {
  const stripped = text.normalize("NFD").replace(MARKS, "");
  const lowered = stripped.toLowerCase().replaceAll("đ", "d");

  return lowered;
}

function partsOf(text: string): string[] {
  const plain = folded(text);
  const parts = plain.match(/[\p{L}\p{N}]+/gu) ?? [];

  return parts;
}

/** Các phần chữ thường còn nguyên dấu, để "Giá" không khớp "Gia". */
export function spelledParts(text: string): string[] {
  const lowered = text.normalize("NFC").toLowerCase();
  const parts = lowered.match(/[\p{L}\p{N}]+/gu) ?? [];

  return parts;
}

function wordValue(word: string): number {
  const lowered = word.toLowerCase();
  const spelled = lowered === FOUR_ALIAS ? "bốn" : lowered;

  const value = NUMBER_WORDS.indexOf(spelled);

  return value;
}

function plainDigits(text: string): string {
  const slashed = text.replace(DOTTED_DATE, "$1/$2/$3");
  const plain = slashed.replace(GROUPED, "").replace(DECIMAL, ".");

  return plain;
}

function tokensOf(text: string): Token[] {
  const matches = [...text.matchAll(TOKEN)];
  const toToken = (match: RegExpExecArray) => {
    const lead = text.slice(0, match.index);

    return { text: match[0], initial: BREAK_BEFORE.test(lead) };
  };

  return matches.map(toToken);
}

function openingName({ token, known }: Candidate): boolean {
  const lowered = token.text.toLowerCase();
  const recognised = spelledParts(token.text).every((part) => known.has(part));

  return recognised && !STARTER_WORDS.includes(lowered);
}

function isName(candidate: Candidate): boolean {
  const { token } = candidate;
  const lowered = token.text.toLowerCase();
  const eligible = CAPITAL.test(token.text) && !GENERIC_CAPITALS.includes(lowered);
  if (!eligible) {
    return false;
  }

  return !token.initial || openingName(candidate);
}

/** Các phần của tên riêng viết giữa câu trong chữ nguồn, để nhận ra tên đứng đầu câu. */
export function knownNames(text: string): Set<string> {
  const tokens = tokensOf(text);
  const common = tokens.filter((token) => !CAPITAL.test(token.text)).map((token) => token.text);
  const ordinary = new Set(common);
  const proper = tokens.filter((token) => !token.initial && CAPITAL.test(token.text) && !ordinary.has(token.text.toLowerCase()));
  const parts = proper.flatMap((token) => spelledParts(token.text));

  return new Set(parts);
}

function numbersIn(text: string): SpokenNumber[] {
  const plain = plainDigits(text);
  const placed = ({ value, at }: Placed) => {
    const lead = plain.slice(0, at);

    return { value, loose: APPROXIMATE.test(lead), dated: DATED.test(lead) };
  };
  const digits = [...plain.matchAll(DIGITS)].map((match) => placed({ value: Number(match[0]), at: match.index }));
  const words = [...plain.matchAll(WORD_COUNT)].map((match) => placed({ value: wordValue(match[1]), at: match.index }));

  return [...digits, ...words];
}

/** Tên riêng, đội và số mà một câu khẳng định. */
export function anchorsOf({ text, known }: { text: string; known: Set<string> }): Anchors {
  const teams = detectFootballTeams(text);
  const rest = stripTeamNames(text);
  const tokens = tokensOf(rest);
  const named = tokens.filter((token) => isName({ token, known }));
  const names = named.map((token) => token.text);
  const numbers = numbersIn(text);

  return { names, teams, numbers };
}

function sourceNumbers(text: string): number[] {
  const unstamped = text.replace(STAMP, "");
  const plain = plainDigits(unstamped);
  const digits = (plain.match(DIGITS) ?? []).map(Number);
  const vietnamese = (plain.match(ANY_WORD_NUMBER) ?? []).map(wordValue);
  const english = (plain.match(ENGLISH_NUMBER) ?? []).map((word) => ENGLISH_NUMBERS[word.toLowerCase()]);

  return [...digits, ...vietnamese, ...english];
}

/** Gom tên, đội, số của chữ nguồn, kèm cách gọi tiếng Việt của tên tiếng Anh. */
export function corpusOf({ text, preamble = "" }: { text: string; preamble?: string }): Corpus {
  const plain = folded(text);
  const aliases = NAME_ALIASES.filter(([, pattern]) => pattern.test(plain));
  const translated = aliases.map(([name]) => name);
  const expanded = [text, preamble, ...translated].join(" ");
  const parts = partsOf(expanded);
  const words = new Set(parts);
  const mentionedTeams = detectFootballTeams(expanded);
  const teams = new Set(mentionedTeams);
  const numbers = sourceNumbers(text);
  const stamps = text.match(STAMP) ?? [];
  const stamped = [...stamps, preamble].join(" ");
  const dates = (stamped.match(DIGITS) ?? []).map(Number);

  return { words, teams, numbers, dates };
}

/** Mọi phần của tên có trong nguồn. */
export function hasName({ name, corpus }: { name: string; corpus: Corpus }): boolean {
  return partsOf(name).every((part) => corpus.words.has(part));
}

/** Con số có trong nguồn: đúng giá trị, làm tròn khi nói ước chừng, "rưỡi", hoặc là ngày đăng. */
export function hasNumber({ number, corpus }: { number: SpokenNumber; corpus: Corpus }): boolean {
  const { value, loose, dated } = number;
  const margin = loose ? value * APPROXIMATE_TOLERANCE : 0;
  const near = (candidate: number) => Math.abs(candidate - value) <= margin;
  const halved = (candidate: number) => candidate % 1 !== 0 && Math.floor(candidate) === value;
  const stamped = dated && corpus.dates.includes(value);

  return stamped || corpus.numbers.some((candidate) => near(candidate) || halved(candidate));
}
