import { MAX_STORIES, MAX_STORIES_PER_MATCH, MIN_LOCAL_STORIES } from "./constants/news.constant";
import { BIG_TEAMS, COMPETITION_WORDS, LOCAL_TEAMS, SIDELINE_WORDS } from "./constants/news-matching.constant";
import { NewsLang } from "./enums/NewsLang.enum";
import { wordPattern } from "./feed-text";
import { matchDayOf, teamPairOf } from "./match-day";
import type { FootballStory } from "./stories";
import { detectFootballTeams } from "./teams";

const SIDELINE = wordPattern(SIDELINE_WORDS);
const LOCAL_LEAGUE = wordPattern(COMPETITION_WORDS["v-league"]);
const OUTLET_WEIGHT = 2;
const LOCAL_WEIGHT = 4;
const BIG_TEAM_WEIGHT = 2;
const LOCAL_PRESS_WEIGHT = 1;
const SIDELINE_PENALTY = 6;

interface RankedStory {
  story: FootballStory;
  local: boolean;
  score: number;
}

function rate(story: FootballStory): RankedStory {
  const titles = story.articles.map((article) => article.title).join(" . ");
  const teams = detectFootballTeams(titles);
  const local = LOCAL_LEAGUE.test(titles) || teams.some((team) => LOCAL_TEAMS.includes(team));
  const big = teams.some((team) => BIG_TEAMS.includes(team));
  const localPress = story.articles.some((article) => article.lang === NewsLang.VI);
  const sideline = SIDELINE.test(titles);
  const bonuses = [local ? LOCAL_WEIGHT : 0, big ? BIG_TEAM_WEIGHT : 0, localPress ? LOCAL_PRESS_WEIGHT : 0, sideline ? -SIDELINE_PENALTY : 0];
  const reach = story.outlets.length * OUTLET_WEIGHT;
  const score = bonuses.reduce((total, bonus) => total + bonus, reach);

  return { story, local, score };
}

function pairOf(article: FootballStory["articles"][number]): string {
  const inTitle = teamPairOf(article.title);
  if (inTitle !== "" || matchDayOf(article) === "") {
    return inTitle;
  }

  return teamPairOf(`${article.title} . ${article.summary}`);
}

function matchOf({ articles }: FootballStory): { pair: string; day: string } {
  const pairs = articles.map(pairOf);
  const days = articles.map(matchDayOf);

  return { pair: pairs.find((pair) => pair !== "") ?? "", day: days.find((day) => day !== "") ?? "" };
}

/**
 * Bỏ tin thứ ba trở đi của cùng một cặp đội trong một ngày đấu, giữ nguyên thứ tự.
 *
 * @remarks Gọi lại sau khi có thân bài, vì ngày đấu thường chỉ nằm trong thân.
 */
export function capStoriesPerMatch(ordered: FootballStory[]): FootballStory[] {
  const matches = ordered.map((story) => ({ story, ...matchOf(story) }));
  const dated = matches.filter(({ day }) => day !== "").map(({ pair, day }) => [pair, day] as const);
  const knownDays = new Map(dated);
  const counts = new Map<string, number>();
  const withinCap = ({ pair, day }: { pair: string; day: string }) => {
    const matchDay = day || (knownDays.get(pair) ?? "");
    const key = [pair, matchDay].join("|");
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);

    return pair === "" || count <= MAX_STORIES_PER_MATCH;
  };
  const kept = matches.filter(withinCap);

  return kept.map(({ story }) => story);
}

/** Xếp tin cho khán giả Việt, giới hạn số tin mỗi trận và giữ suất cho tin trong nước. */
export function rankFootballStories(stories: FootballStory[]): FootballStory[] {
  const ranked = stories.map(rate);
  const byScore = ranked.toSorted((left, right) => right.score - left.score || right.story.publishedAt.getTime() - left.story.publishedAt.getTime());
  const scored = byScore.map((entry) => entry.story);
  const allowed = new Set(capStoriesPerMatch(scored));
  const ordered = byScore.filter((entry) => allowed.has(entry.story));
  const head = withLocalQuota(ordered);
  const kept = new Set(head);
  const tail = ordered.filter((entry) => !kept.has(entry));
  const arranged = [...head, ...tail];

  return arranged.map((entry) => entry.story);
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
