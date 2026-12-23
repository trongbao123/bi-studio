import { VN_OFFSET_HOURS } from "../home/constants/home.constant";
import type { Dossier, DossierSource } from "../story/history-types";
import { MS_PER_HOUR } from "../video-highlights";
import { FPL_FIXTURES_URL, MAX_STORIES, MIN_STORIES } from "./constants/news.constant";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballTopic } from "./enums/FootballTopic.enum";
import { NewsLang } from "./enums/NewsLang.enum";
import { footballResults, footballUpcoming, type PremierLeagueFixture, type PremierLeagueResult } from "./fixtures";
import type { FootballStory, NewsWindow } from "./stories";

const EDITION_TOPICS: Readonly<Record<FootballEdition, string>> = {
  [FootballEdition.MORNING]: "Bản tin bóng đá sáng",
  [FootballEdition.EVENING]: "Bản tin bóng đá tối",
  [FootballEdition.COMEDY]: "Tập hài bóng đá",
};
const SCORE = /(?<![\p{L}\p{N}.\-–/])(\d{1,2})\s?[-–]\s?(\d{1,2})(?![\p{L}\p{N}\-–/]|\.\d)/gu;
const UNIT_AFTER = /^\s*(?:%|(?:năm|tháng|ngày|tuần|giờ|phút|tuổi|người|triệu|tỷ|tỉ|years?|months?|weeks?|days?|hours?|minutes?)(?![\p{L}\p{N}])(?!\s*\d))/iu;
const DATE_BEFORE = /(?:ngày|tối|sáng|chiều|đêm|trưa)\s+$/iu;
const SCORE_BEFORE = /(?:tỷ số|tỉ số)\s+$/iu;

interface ScoreCandidate {
  left: string;
  right: string;
  before: string;
  after: string;
}

function scoreReplacement({ left, right, before, after }: ScoreCandidate): string | null {
  const dateOrRange = left.length === 2 && right.length === 2;
  const measured = UNIT_AFTER.test(after) || DATE_BEFORE.test(before);
  const announced = SCORE_BEFORE.test(before);
  const notScore = dateOrRange || measured;
  if (notScore && !announced) {
    return null;
  }

  const betweenNames = /\p{Lu}[\p{L}.]*\s$/u.test(before) && /^\s\p{Lu}/u.test(after);

  return betweenNames ? "–" : "";
}

/**
 * Gỡ tỉ số dạng số khỏi chữ của báo, để tỉ số trong hồ sơ chỉ đến từ FPL.
 *
 * @remarks Không bắt tỉ số viết bằng chữ; bước soát kịch bản phải đối chiếu lại.
 */
export function stripScores(text: string): string {
  const withoutScores = text.replace(SCORE, (match, left: string, right: string, offset: number) => {
    const before = text.slice(0, offset);
    const after = text.slice(offset + match.length);
    const replacement = scoreReplacement({ left, right, before, after });

    return replacement ?? match;
  });
  const tidied = withoutScores.replace(/\s+/g, " ").replace(/ (?=[,.;:!?])/g, "");

  return tidied.trim();
}

function vietnamTime(date: Date): { clock: string; day: string } {
  const vietnamInstant = date.getTime() + VN_OFFSET_HOURS * MS_PER_HOUR;
  const shifted = new Date(vietnamInstant);
  const iso = shifted.toISOString();
  const clock = iso.slice(11, 16);
  const day = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

  return { clock, day };
}

function vietnamMoment(date: Date): string {
  const { clock, day } = vietnamTime(date);

  return `${clock} ngày ${day}`;
}

function transferStatus({ topics, official }: FootballStory): string[] {
  if (!topics.includes(FootballTopic.TRANSFER)) {
    return [];
  }

  const status = official ? "Trạng thái: báo nêu đã chính thức." : "Trạng thái: chưa chính thức, là tin đồn, phải nói kèm tên báo.";

  return [status];
}

function reportLine({ outlet, title, summary }: FootballStory["articles"][number]): string {
  const headline = stripScores(title);
  const detail = stripScores(summary);
  const punctuated = /[.?!…]$/.test(headline);
  const stop = punctuated ? "" : ".";
  const line = `${outlet}: ${headline}${stop} ${detail}`;

  return line.trim();
}

function storySource(story: FootballStory): DossierSource {
  const { articles, outlets, publishedAt, lang, update } = story;
  const outletList = outlets.join(", ");
  const published = vietnamMoment(publishedAt);
  const status = transferStatus(story);
  const followUp = update ? ["Diễn biến mới của tin đã đưa ở bản trước."] : [];
  const reports = articles.map(reportLine);
  const lines = [`Báo đưa: ${outletList}.`, `Đăng: ${published} (giờ VN).`, ...status, ...followUp, ...reports];
  const text = lines.join("\n");
  const title = stripScores(story.title);
  const [{ url }] = articles;

  return { kind: "web", lang, title, url, text };
}

function resultLine({ home, away, homeScore, awayScore, kickoff }: PremierLeagueResult): string {
  const when = vietnamMoment(kickoff);

  return `${home} ${homeScore}-${awayScore} ${away} (${when}, đã kết thúc)`;
}

function upcomingLine({ home, away, kickoff }: PremierLeagueFixture): string {
  const when = vietnamMoment(kickoff);

  return `${home} gặp ${away} (${when})`;
}

function fplSource({ title, lines }: { title: string; lines: string[] }): DossierSource[] {
  if (lines.length === 0) {
    return [];
  }

  const text = lines.join("\n");

  return [{ kind: "web", lang: NewsLang.VI, title, url: FPL_FIXTURES_URL, text }];
}

/** Đủ tin để làm một bản hay phải bỏ khung. */
export function hasEnoughFootballNews(stories: FootballStory[]): boolean {
  return stories.length >= MIN_STORIES;
}

interface DossierRequest {
  date: string;
  edition: FootballEdition;
  window: NewsWindow;
  stories: FootballStory[];
  fixtures: PremierLeagueFixture[];
  now: Date;
}

/** Hồ sơ của một khung: tối đa 25 tin đã gỡ tỉ số, cộng kết quả và lịch Ngoại hạng Anh từ FPL. */
export function buildFootballDossier({ date, edition, window, stories, fixtures, now }: DossierRequest): Dossier {
  const [year, month, day] = date.split("-");
  const topic = `${EDITION_TOPICS[edition]} ${day}/${month}/${year}`;
  const news = stories.slice(0, MAX_STORIES).map(storySource);
  const results = footballResults({ fixtures, window }).map(resultLine);
  const upcoming = footballUpcoming({ fixtures, window }).map(upcomingLine);
  const resultSources = fplSource({ title: "Kết quả Ngoại hạng Anh", lines: results });
  const upcomingSources = fplSource({ title: "Lịch Ngoại hạng Anh", lines: upcoming });
  const sources = [...news, ...resultSources, ...upcomingSources];
  const fetchedAt = now.toISOString();

  return { topic, sources, fetchedAt };
}
