import { NAME_STOPWORDS, TITLE_STOPWORDS, TOPIC_WORDS, WOMEN_WORDS } from "./constants/news-keywords.constant";
import { FootballTopic } from "./enums/FootballTopic.enum";
import { wordPattern } from "./feed-text";
import { detectFootballTeams, stripTeamNames } from "./teams";

const TOPIC_PATTERNS = Object.values(FootballTopic).map((topic) => ({ topic, pattern: wordPattern(TOPIC_WORDS[topic]) }));
const FIRST_LEG = wordPattern(["lượt đi", "first leg"]);
const SECOND_LEG = wordPattern(["lượt về", "second leg"]);
const NOT_NAMES = new Set(NAME_STOPWORDS);
const STOPWORDS = new Set(TITLE_STOPWORDS);
const WOMEN = wordPattern(WOMEN_WORDS);
const SAME_WORDING_RATIO = 0.4;
const SHARED_ANCHORS = 2;

/** Đặc trưng của một tiêu đề dùng để nhận ra cùng sự kiện. */
export interface TitleSignature {
  teams: string[];
  names: string[];
  topics: FootballTopic[];
  words: string[];
  leg: number | null;
  squad: string;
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

/** Đọc đội, tên riêng, loại sự kiện, lượt trận và lứa đội từ tiêu đề. */
export function titleSignature(title: string): TitleSignature {
  const teams = detectFootballTeams(title);
  const rest = stripTeamNames(title);
  const tokens = rest.match(/[\p{L}\p{N}]+/gu) ?? [];
  const properNouns = tokens.filter((token) => /^[A-Z][a-z]{2,}$/.test(token));
  const loweredNouns = properNouns.map((token) => token.toLowerCase());
  const uniqueNouns = [...new Set(loweredNouns)];
  const names = uniqueNouns.filter((name) => !NOT_NAMES.has(name));
  const loweredTokens = tokens.map((token) => token.toLowerCase());
  const meaningful = loweredTokens.filter((token) => !STOPWORDS.has(token));
  const uniqueWords = new Set([...teams, ...meaningful]);
  const words = [...uniqueWords];
  const matched = TOPIC_PATTERNS.filter(({ pattern }) => pattern.test(title));
  const topics = matched.map(({ topic }) => topic);
  const leg = legOf(title);
  const squad = squadOf(title);

  return { teams, names, topics, words, leg, squad };
}

function compare({ left, right }: { left: string[]; right: string[] }) {
  const shared = left.filter((value) => right.includes(value)).length;
  const bothHaveOwn = shared < left.length && shared < right.length;

  return { shared, bothHaveOwn };
}

function isContradiction({ first, second }: TitlePair): boolean {
  const bothLegs = first.leg !== null && second.leg !== null;
  const otherLeg = bothLegs && first.leg !== second.leg;
  const otherTeams = compare({ left: first.teams, right: second.teams }).bothHaveOwn;
  const otherNames = compare({ left: first.names, right: second.names }).bothHaveOwn;

  const otherSquad = first.squad !== second.squad;

  return [otherLeg, otherSquad, otherTeams, otherNames].includes(true);
}

function isSameWording({ first, second }: TitlePair): boolean {
  const { shared } = compare({ left: first.words, right: second.words });
  const union = first.words.length + second.words.length - shared;

  return shared >= union * SAME_WORDING_RATIO;
}

function isSameAnchoredTopic({ first, second }: TitlePair): boolean {
  const topics = first.topics.filter((topic) => second.topics.includes(topic));
  if (topics.length === 0) {
    return false;
  }

  const teams = compare({ left: first.teams, right: second.teams }).shared;
  const names = compare({ left: first.names, right: second.names }).shared;
  const sharedAppeal = topics.includes(FootballTopic.APPEAL) && teams > 0;
  const enoughAnchors = teams + names >= SHARED_ANCHORS || names > 0;

  return enoughAnchors || sharedAppeal;
}

/**
 * Hai tiêu đề có nói về cùng một sự kiện không.
 *
 * @remarks Thà để hai tin trùng còn hơn gộp nhầm: hai bên đều có đội hoặc tên riêng mà bên kia không có thì coi là khác.
 */
export function isSameEvent(pair: TitlePair): boolean {
  if (isContradiction(pair)) {
    return false;
  }

  return isSameWording(pair) || isSameAnchoredTopic(pair);
}
