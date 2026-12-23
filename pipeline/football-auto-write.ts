import { textProvider } from "@/lib/ai";
import { BULLETIN_VERSION } from "@/lib/football/constants/edition.constant";
import type { FootballBulletinPick, FootballBulletinSnapshot, FootballSourceLink } from "@/lib/football/edition-bulletin";
import { FootballAutoOutcome } from "@/lib/football/enums/FootballAutoOutcome.enum";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import { FootballScriptStatus } from "@/lib/football/enums/FootballScriptStatus.enum";
import { confirmedMatchKey } from "@/lib/football/match-scores";
import { toUsedStory, type FootballStory } from "@/lib/football/stories";
import { detectFootballTeams } from "@/lib/football/teams";
import type { FootballJob } from "./football-auto-state";
import { readFootballHistory, skipFootballEdition } from "./football-edition";
import { saveFootballScript } from "./football-edition-script";
import { assertFootballClaim, saveFootballCollection, writeFootballEdition } from "./football-edition-store";
import { collectFootballNews } from "./football-news";
import { footballScriptInputs, produceFootballScript, type FootballScriptOutcome } from "./football-script";

const REASON_MAX_CHARS = 500;

/** Bước viết dừng lượt (`outcome`) hoặc đã lưu kịch bản và để lại video cần dựng (`videoId`). */
export interface FootballEpisodeWrite {
  /** Kết cục khi không dựng. */
  outcome: FootballAutoOutcome | null;
  /** Video của khung khi đã có kịch bản. */
  videoId: number | null;
}

type FootballNews = Awaited<ReturnType<typeof collectFootballNews>>;

interface Written {
  job: FootballJob;
  news: FootballNews;
  script: FootballScriptOutcome;
}

const stopped = (outcome: FootballAutoOutcome): FootballEpisodeWrite => ({ outcome, videoId: null });

function sourceLinks({ storyIds, stories }: { storyIds: string[]; stories: FootballStory[] }): FootballSourceLink[] {
  const told = stories.filter((story) => storyIds.includes(story.id));
  const articles = told.flatMap((story) => story.articles);

  return articles.map(({ outlet, url }) => ({ outlet, url }));
}

function bulletinPicks({ news, script }: Omit<Written, "job">): FootballBulletinPick[] {
  const toPick = (pick: FootballScriptOutcome["picks"][number]): FootballBulletinPick => {
    const { id, storyIds, headline, outlets, transfer, sensitivity, region, court, unconfirmed } = pick;
    const links = sourceLinks({ storyIds, stories: news.stories });

    return { id, storyIds, headline, outlets, transfer, sensitivity, region, court, unconfirmed, links };
  };

  return script.picks.map(toPick);
}

async function skip({ job, reason }: { job: FootballJob; reason: string }): Promise<FootballEpisodeWrite> {
  await skipFootballEdition({ claim: job.claim, reason });

  return stopped(FootballAutoOutcome.SKIPPED);
}

async function rejectScript({ job, script }: Omit<Written, "news">): Promise<FootballEpisodeWrite> {
  const notes = script.issues.map((issue) => issue.note);
  const reason = `Kịch bản còn lỗi: ${notes.join("; ")}`.slice(0, REASON_MAX_CHARS);
  console.warn(`⚠ ${reason}`);
  const patch = { status: FootballEditionStatus.FAILED, reason };
  await writeFootballEdition({ claim: job.claim, patch });

  return stopped(FootballAutoOutcome.REJECTED);
}

function toldStories({ news, script }: Omit<Written, "job">) {
  const toldIdList = script.picks.flatMap((pick) => pick.storyIds);
  const toldIds = new Set(toldIdList);
  const told = news.stories.filter((story) => toldIds.has(story.id));

  return told.map(toUsedStory);
}

function toldMatchKeys({ news, script }: Omit<Written, "job">): string[] {
  const teamsBySegment = script.segments.map((segment) => new Set(detectFootballTeams(segment.text)));
  const isTold = ({ home, away }: FootballNews["confirmedResults"][number]) => {
    const pair = detectFootballTeams(`${home} . ${away}`);
    const namesBoth = (teams: Set<string>) => pair.every((team) => teams.has(team));

    return pair.length > 1 && teamsBySegment.some(namesBoth);
  };
  const told = news.confirmedResults.filter(isTold);

  return told.map(confirmedMatchKey);
}

async function saveScript({ job, news, script }: Written): Promise<FootballEpisodeWrite> {
  const { claim } = job;
  const { date, edition } = claim.slot;
  const { resultIds, dossier, fixtures, confirmedResults: confirmed } = news;
  const usedStories = toldStories({ news, script });
  const matchKeys = toldMatchKeys({ news, script });
  await saveFootballCollection({ claim, usedStories, resultIds, matchKeys });

  const { title, outline, content, segments, warnings } = script;
  const picks = bulletinPicks({ news, script });
  const { results, upcoming } = footballScriptInputs(news);
  const bulletin: FootballBulletinSnapshot = { version: BULLETIN_VERSION, date, edition, title, segments, picks, results, upcoming, fixtures, confirmed, warnings };
  const { videoId } = await saveFootballScript({ claim, title, outline, content, dossier, bulletin });

  return { outcome: null, videoId };
}

async function scriptFor({ job, news }: Omit<Written, "script">): Promise<FootballScriptOutcome> {
  const { claim, signal } = job;
  const { date, edition } = claim.slot;
  const collected = news.stories.map(toUsedStory);
  await saveFootballCollection({ claim, usedStories: collected, resultIds: news.resultIds });

  const request = { date, edition, ...footballScriptInputs(news) };
  const authorize = () => assertFootballClaim(claim);
  const script = await produceFootballScript({ ...request, ai: textProvider(), authorize, signal });

  signal.throwIfAborted();

  return script;
}

function finishScript(written: Written): Promise<FootballEpisodeWrite> {
  const { job, script } = written;
  if (script.status === FootballScriptStatus.NOT_ENOUGH_NEWS) {
    return skip({ job, reason: `Biên tập chỉ giữ được ${script.picks.length} tin` });
  }

  if (script.status === FootballScriptStatus.REJECTED) {
    return rejectScript({ job, script });
  }

  return saveScript(written);
}

/**
 * Gom tin, biên tập, viết, soát rồi lưu chương, video và bản tin. Mỗi lượt AI đều hỏi lại quyền giữ khung.
 * @param job - khung chưa có kịch bản
 * @returns video để dựng, hoặc kết cục bỏ khung hay kịch bản bị loại
 */
export async function writeFootballEpisode(job: FootballJob): Promise<FootballEpisodeWrite> {
  const { claim, signal } = job;
  const { date, edition } = claim.slot;
  const history = await readFootballHistory(claim);
  const news = await collectFootballNews({ date, edition, ...history });

  signal.throwIfAborted();
  if (!news.enough) {
    return skip({ job, reason: `Chỉ có ${news.stories.length} tin dùng được` });
  }

  const script = await scriptFor({ job, news });

  return finishScript({ job, news, script });
}
