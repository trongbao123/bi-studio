import { NAME_STOPWORDS, TITLE_STOPWORDS, TOPIC_WORDS, WOMEN_WORDS } from "./constants/news-keywords.constant";
import { COMPETITION_WORDS, LOSS_WORDS, MOVE_WORDS, SPECIFIC_TOPICS, WIN_WORDS } from "./constants/news-matching.constant";
import { FootballTopic } from "./enums/FootballTopic.enum";
import { wordPattern } from "./feed-text";
import { detectFootballTeams, stripTeamNames } from "./teams";

const TOPIC_PATTERNS = Object.values(FootballTopic).map((topic) => ({ topic, pattern: wordPattern(TOPIC_WORDS[topic]) }));
const COMPETITIONS = Object.entries(COMPETITION_WORDS).map(([competition, words]) => ({ competition, pattern: wordPattern(words) }));
const FIRST_LEG = wordPattern(["lượt đi", "first leg"]);
const SECOND_LEG = wordPattern(["lượt về", "second leg"]);
const WIN = wordPattern(WIN_WORDS);
const LOSS = wordPattern(LOSS_WORDS);
const MOVE = wordPattern(MOVE_WORDS);
const WOMEN = wordPattern(WOMEN_WORDS);
const NOT_NAMES = new Set(NAME_STOPWORDS);
const STOPWORDS = new Set(TITLE_STOPWORDS);
const SAME_WORDING_RATIO = 0.6;
const ANCHORED_WORDING_RATIO = 0.4;
const ENTITY_WORDING_RATIO = 0.3;
const NEAR_DUPLICATE_RATIO = 0.75;
const SHARED_ANCHORS = 2;
const TEAM_REACH = 25;

/** Đặc trưng của một tiêu đề dùng để nhận ra cùng sự kiện. */
export interface TitleSignature {
  teams: string[];
  names: string[];
  competitions: string[];
  topics: FootballTopic[];
  words: string[];
  winners: string[];
  losers: string[];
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

function anchorsIn(text: string): string[] {
  return [...detectFootballTeams(text), ...namesIn(text)];
}

function outcomeOf(title: string): { winners: string[]; losers: string[] } {
  const win = WIN.exec(title);
  const verb = win ?? LOSS.exec(title);
  if (!verb) {
    return { winners: [], losers: [] };
  }

  const before = title.slice(0, verb.index);
  const [clause] = title.slice(verb.index + verb[0].length).split(/[,:;]/);
  const subjects = anchorsIn(before);
  const objects = subjects.length > 0 ? anchorsIn(clause) : [];

  return win ? { winners: subjects, losers: objects } : { winners: objects, losers: subjects };
}

function movesToTeam(title: string): boolean {
  const move = MOVE.exec(title);
  if (!move) {
    return false;
  }

  const after = title.slice(move.index + move[0].length).trimStart().slice(0, TEAM_REACH);
  const [firstWord] = after.split(" ");

  return detectFootballTeams(after).length > 0 && /^\p{Lu}/u.test(firstWord);
}

function topicsIn(title: string): FootballTopic[] {
  const matched = TOPIC_PATTERNS.filter(({ pattern }) => pattern.test(title));
  const topics = matched.map(({ topic }) => topic);
  const unlisted = !topics.includes(FootballTopic.TRANSFER) && movesToTeam(title);

  return unlisted ? [...topics, FootballTopic.TRANSFER] : topics;
}

/** Đọc đội, tên riêng, giải, loại sự kiện, kết quả và lứa đội từ tiêu đề. */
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
  const topics = topicsIn(title);
  const { winners, losers } = outcomeOf(title);
  const leg = legOf(title);
  const squad = squadOf(title);
  const round = /(?<!\p{L})(?:vòng|round) (\d+)/iu.exec(title)?.[1] ?? "";

  return { teams, names, competitions, topics, words, winners, losers, leg, squad, round };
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

function differ({ left, right }: { left: string | number | null; right: string | number | null }): boolean {
  const both = left !== null && right !== null && left !== "" && right !== "";

  return both && left !== right;
}

function opposes({ first, second }: TitlePair): boolean {
  return compare({ left: first.winners, right: second.losers }).shared > 0;
}

function isContradiction(pair: TitlePair): boolean {
  const { first, second } = pair;
  const teams = compare({ left: first.teams, right: second.teams });
  const names = compare({ left: first.names, right: second.names });
  const oneMatch = teams.shared < SHARED_ANCHORS;
  const otherSubjects = oneMatch && (teams.bothHaveOwn || names.bothHaveOwn);
  const bothCompetitions = first.competitions.length > 0 && second.competitions.length > 0;
  const otherCompetition = bothCompetitions && sharedValues({ left: first.competitions, right: second.competitions }).length === 0;
  const otherStage = differ({ left: first.leg, right: second.leg }) || differ({ left: first.round, right: second.round });
  const reversed = opposes(pair) || opposes({ first: second, second: first });
  const oneTransfer = first.topics.includes(FootballTopic.TRANSFER) !== second.topics.includes(FootballTopic.TRANSFER);
  const otherSquad = first.squad !== second.squad;

  return [otherSubjects, otherCompetition, otherStage, reversed, oneTransfer, otherSquad].includes(true);
}

function isSameWording(pair: TitlePair): boolean {
  const { first, second } = pair;
  const ratio = wordingRatio(pair);
  const teams = compare({ left: first.teams, right: second.teams }).shared;
  const names = compare({ left: first.names, right: second.names });
  const entities = teams + names.shared;
  const anchors = entities + sharedValues({ left: first.competitions, right: second.competitions }).length;
  const ownNames = names.shared < first.names.length || names.shared < second.names.length;
  const anchored = ratio >= ANCHORED_WORDING_RATIO && anchors >= SHARED_ANCHORS;
  const sameSubjects = ratio >= ENTITY_WORDING_RATIO && entities >= SHARED_ANCHORS && !ownNames;

  return ratio >= SAME_WORDING_RATIO || anchored || sameSubjects;
}

function isSameAnchoredTopic({ first, second }: TitlePair): boolean {
  const topics = sharedValues({ left: first.topics, right: second.topics });
  if (topics.length === 0) {
    return false;
  }

  const teams = compare({ left: first.teams, right: second.teams }).shared;
  const entities = teams + compare({ left: first.names, right: second.names }).shared;
  const specific = topics.some((topic) => SPECIFIC_TOPICS.includes(topic));

  return entities >= SHARED_ANCHORS || (specific && entities > 0);
}

/**
 * Hai tiêu đề có nói về cùng một sự kiện không.
 *
 * @remarks Thà để hai tin trùng còn hơn gộp nhầm: cần hai điểm neo (một nếu là án, sa thải, bổ nhiệm, bốc thăm) và không mâu thuẫn.
 */
export function isSameEvent(pair: TitlePair): boolean {
  if (isContradiction(pair)) {
    return false;
  }

  return isSameWording(pair) || isSameAnchoredTopic(pair);
}

/** Hai tiêu đề gần như một câu chữ. */
export function isNearDuplicate(pair: TitlePair): boolean {
  return wordingRatio(pair) >= NEAR_DUPLICATE_RATIO && !isContradiction(pair);
}

/** Cùng chủ thể, dù nội dung đã khác: để đánh dấu diễn biến mới của tin đã đưa. */
export function isRelatedStory(pair: TitlePair): boolean {
  const { first, second } = pair;
  const names = compare({ left: first.names, right: second.names }).shared;
  const teams = compare({ left: first.teams, right: second.teams }).shared;
  const topics = sharedValues({ left: first.topics, right: second.topics }).length;
  const sameSubject = names > 0 || (teams > 0 && topics > 0);

  return sameSubject || isSameEvent(pair);
}
