import { MAX_REACH, MAX_STORIES, MAX_STORIES_PER_MATCH, MIN_LOCAL_STORIES } from "./constants/news.constant";
import { BIG_TEAMS, COMPETITION_WORDS, LOCAL_TEAMS, SIDELINE_WORDS } from "./constants/news-matching.constant";
import { NewsLang } from "./enums/NewsLang.enum";
import { wordPattern } from "./feed-text";
import { matchDayOf, teamPairOf } from "./match-day";
import type { FootballStory } from "./stories";
import { sharesName, titleSignature } from "./stories-signature";
import { detectFootballTeams } from "./teams";

const SIDELINE = wordPattern(SIDELINE_WORDS);
const LOCAL_LEAGUE = wordPattern(COMPETITION_WORDS["v-league"]);
const OUTLET_WEIGHT = 2;
const LOCAL_WEIGHT = 4;
const BIG_TEAM_WEIGHT = 2;
const LOCAL_PRESS_WEIGHT = 1;
const SIDELINE_PENALTY = 6;

interface StoryProfile {
  story: FootballStory;
  names: string[];
  pair: string;
}

interface RankedStory {
  story: FootballStory;
  local: boolean;
  score: number;
}

const namesOf = (title: string) => titleSignature(title).names;

function profile(story: FootballStory): StoryProfile {
  const nameLists = story.articles.map((article) => namesOf(article.title));
  const names = nameLists.flat();
  const pairs = story.articles.map((article) => teamPairOf(article.title));
  const pair = pairs.find((found) => found !== "") ?? "";

  return { story, names, pair };
}

function isRelated({ own, other }: { own: StoryProfile; other: StoryProfile }): boolean {
  const samePair = own.pair !== "" && other.pair === own.pair;

  return other === own || samePair || sharesName({ first: own.names, second: other.names });
}

function reachOf({ own, all }: { own: StoryProfile; all: StoryProfile[] }): number {
  const related = all.filter((other) => isRelated({ own, other }));
  const outletLists = related.map((other) => other.story.outlets);
  const names = outletLists.flat();
  const outlets = new Set(names);

  return Math.min(outlets.size, MAX_REACH);
}

function rate({ own, all }: { own: StoryProfile; all: StoryProfile[] }): RankedStory {
  const { story } = own;
  const titles = story.articles.map((article) => article.title).join(" . ");
  const teams = detectFootballTeams(titles);
  const local = LOCAL_LEAGUE.test(titles) || teams.some((team) => LOCAL_TEAMS.includes(team));
  const big = teams.some((team) => BIG_TEAMS.includes(team));
  const localPress = story.articles.some((article) => article.lang === NewsLang.VI);
  const sideline = SIDELINE.test(titles);
  const bonuses = [local ? LOCAL_WEIGHT : 0, big ? BIG_TEAM_WEIGHT : 0, localPress ? LOCAL_PRESS_WEIGHT : 0, sideline ? -SIDELINE_PENALTY : 0];
  const reach = reachOf({ own, all }) * OUTLET_WEIGHT;
  const score = bonuses.reduce((total, bonus) => total + bonus, reach);

  return { story, local, score };
}

function demoteRepeatedPairs(ordered: RankedStory[]): RankedStory[] {
  const counts = new Map<string, number>();
  const front: RankedStory[] = [];
  const back: RankedStory[] = [];
  for (const entry of ordered) {
    const { pair } = profile(entry.story);
    const undated = entry.story.articles.every((article) => matchDayOf(article) === "");
    const repeatable = pair !== "" && undated;
    const count = (counts.get(pair) ?? 0) + (repeatable ? 1 : 0);
    counts.set(pair, count);
    const crowded = repeatable && count > MAX_STORIES_PER_MATCH;
    (crowded ? back : front).push(entry);
  }

  return [...front, ...back];
}

function withLocalQuota(ordered: RankedStory[]): RankedStory[] {
  const top = ordered.slice(0, MAX_STORIES);
  const present = top.filter((entry) => entry.local).length;
  const missing = Math.max(MIN_LOCAL_STORIES - present, 0);
  const promoted = ordered.slice(MAX_STORIES).filter((entry) => entry.local).slice(0, missing);
  const others = top.filter((entry) => !entry.local);
  const demoted = new Set(others.slice(others.length - promoted.length));
  const stayed = top.filter((entry) => promoted.length === 0 || !demoted.has(entry));

  return [...stayed, ...promoted];
}

/** Xếp tin cho khán giả Việt và giữ suất cho tin trong nước; chỉ đổi thứ tự, không bỏ tin. */
export function rankFootballStories(stories: FootballStory[]): FootballStory[] {
  const all = stories.map(profile);
  const ranked = all.map((own) => rate({ own, all }));
  const byScore = ranked.toSorted((left, right) => right.score - left.score || right.story.publishedAt.getTime() - left.story.publishedAt.getTime());
  const ordered = demoteRepeatedPairs(byScore);
  const head = withLocalQuota(ordered);
  const kept = new Set(head);
  const tail = ordered.filter((entry) => !kept.has(entry));
  const arranged = [...head, ...tail];

  return arranged.map((entry) => entry.story);
}
