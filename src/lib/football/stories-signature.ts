import { NAME_STOPWORDS, TITLE_STOPWORDS, TOPIC_WORDS, WOMEN_WORDS } from "./constants/news-keywords.constant";
import { COMPETITION_WORDS } from "./constants/news-matching.constant";
import { FootballTopic } from "./enums/FootballTopic.enum";
import { wordPattern } from "./feed-text";
import { detectFootballTeams, stripTeamNames } from "./teams";

const TOPIC_PATTERNS = Object.values(FootballTopic).map((topic) => ({ topic, pattern: wordPattern(TOPIC_WORDS[topic]) }));
const COMPETITIONS = Object.entries(COMPETITION_WORDS).map(([competition, words]) => ({ competition, pattern: wordPattern(words) }));
const FIRST_LEG = wordPattern(["lượt đi", "first leg"]);
const SECOND_LEG = wordPattern(["lượt về", "second leg"]);
const WOMEN = wordPattern(WOMEN_WORDS);
const NOT_NAMES = new Set(NAME_STOPWORDS);
const STOPWORDS = new Set(TITLE_STOPWORDS);
const NEAR_DUPLICATE_RATIO = 0.75;
const UNTITLED_TOPIC_RATIO = 0.4;
const ROUNDUP_NAMES = 3;

/** Đặc trưng của một tiêu đề. */
export interface TitleSignature {
  teams: string[];
  names: string[];
  competitions: string[];
  topics: FootballTopic[];
  words: string[];
  leg: number | null;
  squad: string;
  round: string;
}

interface TitlePair {
  first: TitleSignature;
  second: TitleSignature;
}

function legOf(title: string): number | null {
  if (FIRST_LEG.test(title)) {
    return 1;
  }

  return SECOND_LEG.test(title) ? 2 : null;
}

function squadOf(title: string): string {
  const women = WOMEN.test(title);
  const ageGroup = /(?<!\p{L})u\.?(\d{2})(?!\d)/iu.exec(title)?.[1] ?? "";

  return `${women}:${ageGroup}`;
}

function trimStopwords(run: string[]): string[] {
  const isName = (word: string) => !NOT_NAMES.has(word.toLowerCase());
  const start = run.findIndex(isName);
  const end = run.findLastIndex(isName);

  if (start === -1) {
    return [];
  }

  return run.slice(start, end + 1);
}

function nameOfRun(run: string[]): string {
  const words = trimStopwords(run);
  const lone = words.length === 1 && !/^[A-Z][a-z]{2,}$/.test(words[0]);
  if (lone) {
    return "";
  }

  return words.join(" ").toLowerCase();
}

function capitalizedRuns(segment: string): string[][] {
  const runs: string[][] = [[]];
  for (const word of segment.split(/\s+/)) {
    const proper = /^\p{Lu}/u.test(word) && /\p{Ll}/u.test(word);
    if (proper) {
      runs.at(-1)?.push(word.replace(/['’]s$/, ""));
    } else {
      runs.push([]);
    }
  }

  return runs.filter((run) => run.length > 0);
}

function namesIn(title: string): string[] {
  const withoutTeams = stripTeamNames(title);
  const rest = COMPETITIONS.reduce((text, { pattern }) => text.replace(pattern, " | "), withoutTeams);
  const segments = rest.split(/[^\p{L}\p{N}'’ ]+/u);
  const names = segments.flatMap(capitalizedRuns).map(nameOfRun);
  const named = names.filter((name) => name !== "");
  const unique = new Set(named);

  return [...unique];
}

const STRONG_SUBJECTS = 3;

/** Đọc đội, tên riêng, giải, loại sự kiện, lượt trận và lứa đội từ tiêu đề. */
export function titleSignature(title: string): TitleSignature {
  const teams = detectFootballTeams(title);
  const names = namesIn(title);
  const found = COMPETITIONS.filter(({ pattern }) => pattern.test(title));
  const competitions = found.map(({ competition }) => competition);
  const tokens = stripTeamNames(title).match(/[\p{L}\p{N}]+/gu) ?? [];
  const loweredTokens = tokens.map((token) => token.toLowerCase());
  const meaningful = loweredTokens.filter((token) => !STOPWORDS.has(token));
  const uniqueWords = new Set([...teams, ...meaningful]);
  const words = [...uniqueWords];
  const matched = TOPIC_PATTERNS.filter(({ pattern }) => pattern.test(title));
  const topics = matched.map(({ topic }) => topic);
  const leg = legOf(title);
  const squad = squadOf(title);
  const round = /(?<!\p{L})(?:vòng|round|thứ) (\d+)/iu.exec(title)?.[1] ?? "";

  return { teams, names, competitions, topics, words, leg, squad, round };
}

const sameName = ({ left, right }: { left: string; right: string }) => {
  const leftWords = left.split(" ");
  const rightWords = right.split(" ");

  return leftWords.every((word) => rightWords.includes(word)) || rightWords.every((word) => leftWords.includes(word));
};

function compare({ left, right }: { left: string[]; right: string[] }) {
  const shared = left.filter((value) => right.some((other) => sameName({ left: value, right: other }))).length;
  const matchedRight = right.filter((value) => left.some((other) => sameName({ left: value, right: other }))).length;
  const bothHaveOwn = shared < left.length && matchedRight < right.length;

  return { shared, bothHaveOwn };
}

function sharedValues<Value>({ left, right }: { left: Value[]; right: Value[] }): Value[] {
  return left.filter((value) => right.includes(value));
}

function wordingRatio({ first, second }: TitlePair): number {
  const shared = sharedValues({ left: first.words, right: second.words }).length;
  const union = first.words.length + second.words.length - shared;

  return union === 0 ? 0 : shared / union;
}

const isNearWording = (pair: TitlePair) => wordingRatio(pair) >= NEAR_DUPLICATE_RATIO;

function differ({ left, right }: { left: string | number | null; right: string | number | null }): boolean {
  const both = left !== null && right !== null && left !== "" && right !== "";

  return both && left !== right;
}

function isMirrored(pair: TitlePair): boolean {
  const [home, away] = pair.first.teams;
  const [otherHome, otherAway] = pair.second.teams;
  const reversed = away !== undefined && home === otherAway && away === otherHome;

  return reversed && isNearWording(pair);
}

/** Khác giải, lượt, vòng, lứa đội, hoặc tít đảo ngược chủ khách: không thể là một trận. */
export function isOtherFixture(pair: TitlePair): boolean {
  const { first, second } = pair;
  const bothCompetitions = first.competitions.length > 0 && second.competitions.length > 0;
  const otherCompetition = bothCompetitions && sharedValues({ left: first.competitions, right: second.competitions }).length === 0;
  const otherStage = differ({ left: first.leg, right: second.leg }) || differ({ left: first.round, right: second.round });
  const otherSquad = first.squad !== second.squad;

  return [otherCompetition, otherStage, otherSquad, isMirrored(pair)].includes(true);
}

function otherSubjects({ first, second }: TitlePair): boolean {
  const teams = compare({ left: first.teams, right: second.teams });
  const names = compare({ left: first.names, right: second.names });

  if (teams.bothHaveOwn) {
    return true;
  }
  if (teams.shared > 0 && names.shared > 0) {
    return false;
  }

  const oneTransfer = first.topics.includes(FootballTopic.TRANSFER) !== second.topics.includes(FootballTopic.TRANSFER);

  return names.bothHaveOwn || oneTransfer;
}

const isContradiction = (pair: TitlePair) => isOtherFixture(pair) || otherSubjects(pair);

function isRoundup({ names, teams }: TitleSignature): boolean {
  const manyTeams = names.length >= 2 && teams.length >= 2;

  return manyTeams || names.length >= ROUNDUP_NAMES;
}

function isSameSubjectTopic(pair: TitlePair): boolean {
  const { first, second } = pair;
  const teams = compare({ left: first.teams, right: second.teams }).shared;
  const names = compare({ left: first.names, right: second.names }).shared;
  const topics = sharedValues({ left: first.topics, right: second.topics }).length;
  const sameSubjects = teams > 0 && names > 0;
  const bridged = isRoundup(first) || isRoundup(second);
  const strong = teams + names >= STRONG_SUBJECTS && wordingRatio(pair) >= UNTITLED_TOPIC_RATIO;
  const enough = topics > 0 || strong;

  return sameSubjects && enough && !bridged;
}

/** Hai tiêu đề có chia sẻ một tên riêng (nhân vật chính) không. */
export function sharesName({ first, second }: { first: string[]; second: string[] }): boolean {
  return compare({ left: first, right: second }).shared > 0;
}

/**
 * Hai tiêu đề có chắc là một sự kiện không: gần trùng tít, hoặc cùng người, đội và chủ đề.
 *
 * @remarks Không chắc thì để rời; bài tường thuật cùng trận được gộp riêng theo cặp đội và ngày đấu.
 */
export function isSameEvent(pair: TitlePair): boolean {
  if (isContradiction(pair)) {
    return false;
  }

  return isNearWording(pair) || isSameSubjectTopic(pair);
}

/** Hai tiêu đề gần như một câu chữ. */
export function isNearDuplicate(pair: TitlePair): boolean {
  return isNearWording(pair) && !isContradiction(pair);
}

/** Cùng chủ thể: chỉ đủ để gợi ý "có thể trùng bản trước". */
export function isRelatedStory(pair: TitlePair): boolean {
  const { first, second } = pair;
  const names = compare({ left: first.names, right: second.names }).shared;
  const teams = compare({ left: first.teams, right: second.teams }).shared;
  const topics = sharedValues({ left: first.topics, right: second.topics }).length;
  const sameSubject = names > 0 || (teams > 0 && topics > 0);

  return sameSubject || isSameEvent(pair);
}
