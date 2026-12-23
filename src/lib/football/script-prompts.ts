import { FootballPromptKey } from "../prompts/enums/FootballPromptKey.enum";
import { absentPromptKeys, PromptPackError, promptText, rejectedPromptKeys } from "../prompts/store";
import { EDITION_NAMES, SLOT_HOURS, VN_KICKOFF_FORMAT } from "./constants/script.constant";
import { FPL_SOURCE_ID } from "./constants/evidence.constant";
import type { FootballPick } from "./editorial";
import { articleText, footballDataBlock, vietnamStamp } from "./editorial-text";
import { FootballEdition } from "./enums/FootballEdition.enum";
import type { EvidenceSource } from "./evidence";
import type { PremierLeagueFixture, PremierLeagueResult } from "./fixtures";
import type { ConfirmedResult } from "./interfaces/confirmed-result.interface";
import type { ConfirmedMatch } from "./match-scores";
import { scriptWordRange } from "./script";
import type { FootballStory, IdentifiedArticle } from "./stories";

/** Một khung bản tin cần viết. */
export interface BulletinContext {
  date: string;
  edition: FootballEdition;
  results: readonly PremierLeagueResult[];
  upcoming: readonly PremierLeagueFixture[];
  /** Tỉ số giải khác đã được ít nhất hai báo xác nhận. */
  confirmed?: readonly ListedResult[];
}

/** Kết quả đã xác nhận; sân nhà chưa rõ và luân lưu chỉ có ở một số trận. */
export type ListedResult = ConfirmedResult & Partial<Pick<ConfirmedMatch, "venueKnown" | "penalties">>;

/** Mọi trận được phép nêu tỉ số: FPL rồi tới danh sách đã xác nhận. */
export function scoredResults({ results, confirmed = [] }: BulletinContext): (PremierLeagueResult | ListedResult)[] {
  return [...results, ...confirmed];
}

interface EditorialBrief {
  date: string;
  edition: FootballEdition;
  stories: FootballStory[];
  feedback: string;
}

interface SegmentBrief {
  context: BulletinContext;
  picks: FootballPick[];
  current: string;
  feedback: string;
}

const EMPHASIS_KEYS: Readonly<Partial<Record<FootballEdition, FootballPromptKey>>> = {
  [FootballEdition.MORNING]: FootballPromptKey.EmphasisMorning,
  [FootballEdition.EVENING]: FootballPromptKey.EmphasisEvening,
};
const KICKOFF_FORMAT = new Intl.DateTimeFormat("vi-VN", VN_KICKOFF_FORMAT);
const NOTHING = "(không có)";

/** Chặn sớm trước lượt AI đầu: khoá bóng đá thiếu hay sai, hoặc khung chưa hỗ trợ, thì ném lỗi. */
export function assertBulletinPrompts(edition: FootballEdition): void {
  if (!EMPHASIS_KEYS[edition]) {
    throw new Error(`Khung "${edition}" chưa viết được: tập hài làm ở lát sau.`);
  }

  const keys = Object.values(FootballPromptKey);
  const missing = absentPromptKeys(keys);
  const invalid = rejectedPromptKeys(keys);
  const faults = [...missing.map((key) => `thiếu ${key}`), ...invalid.map((key) => `sai loại/biến ${key}`)];
  const faultList = faults.join(", ");
  if (faultList) {
    throw new PromptPackError(`Kho prompt bóng đá không dùng được: ${faultList}`, { missing, invalid });
  }
}

/** Dòng nêu ngày và khung phát, để "hôm nay", "tối nay" được quy đúng theo ngày đăng. */
export function bulletinHeader({ date, edition }: { date: string; edition: FootballEdition }): string {
  const [year, month, day] = date.split("-");
  const name = EDITION_NAMES[edition];
  const hour = SLOT_HOURS[edition];

  const header = `${name} ngày ${day}/${month}/${year}, phát lúc ${hour} giờ VN. "Hôm nay", "tối nay" trong một bài hiểu theo giờ đăng của bài đó.`;

  return header;
}

function originOf({ league, sources, venueKnown, penalties }: ListedResult): string {
  const shootout = penalties ? `, luân lưu ${penalties.home}-${penalties.away}` : "";
  const venue = venueKnown === false ? ", không rõ sân nhà" : "";
  const competition = league ? `, giải ${league}` : "";
  const outlets = sources.join(", ");
  const origin = `${shootout}${venue}${competition}, theo ${outlets}`;

  return origin;
}

function playedLine(match: PremierLeagueResult | ListedResult): string {
  const { kickoff } = match;
  if (!("league" in match)) {
    const stamp = vietnamStamp(kickoff);

    return `đá ${stamp}, đã kết thúc`;
  }

  const day = vietnamStamp(kickoff).split(" ").slice(1).join(" ");
  const origin = originOf(match);

  return `đá ${day}, đã kết thúc${origin}`;
}

function resultLine(match: PremierLeagueResult | ListedResult): string {
  const { home, away, homeScore, awayScore } = match;
  const played = playedLine(match);
  const line = `${home} ${homeScore}-${awayScore} ${away} (${played})`;

  return line;
}

function resultLines(results: readonly (PremierLeagueResult | ListedResult)[]): string {
  const lines = results.map(resultLine);

  return lines.join("\n") || NOTHING;
}

function fixtureLine({ home, away, kickoff }: PremierLeagueFixture): string {
  const when = KICKOFF_FORMAT.format(kickoff);

  return `${home} gặp ${away} (${when}, giờ VN)`;
}

function fixtureLines(upcoming: readonly PremierLeagueFixture[]): string {
  const lines = upcoming.map(fixtureLine);

  return lines.join("\n") || NOTHING;
}

function sourceBlock({ context, picks }: { context: BulletinContext; picks: FootballPick[] }): string {
  const header = bulletinHeader(context);
  const stories = picks.flatMap((pick) => pick.stories);

  const newsBlock = footballDataBlock(stories);
  const block = `${header}\n${newsBlock}`;

  return block;
}

function rundownLine({ pick, order }: { pick: FootballPick; order: number }): string {
  const { id, storyIds, transfer, sensitivity, outlets, court, unconfirmed } = pick;
  const mergedIds = storyIds.join(", ");
  const merged = storyIds.length > 1 ? ` (gộp ${mergedIds})` : "";
  const flags = [court ? "tin toà án" : "", unconfirmed ? "chưa xác nhận" : ""].filter(Boolean);
  const extra = flags.map((flag) => ` | ${flag}`).join("");
  const outletList = outlets.join(", ");
  const line = `${order}. Mã tin ${id}${merged} | chuyển nhượng: ${transfer} | nhạy cảm: ${sensitivity} | báo: ${outletList}${extra}`;

  return line;
}

/** Prompt của lượt biên tập. */
export function editorialPrompt({ date, edition, stories, feedback }: EditorialBrief) {
  const system = promptText(FootballPromptKey.EditorialSystem);
  const header = bulletinHeader({ date, edition });
  const newsBlock = `${header}\n${footballDataBlock(stories)}`;
  const prompt = promptText(FootballPromptKey.EditorialPrompt, { edition, date, stories: newsBlock, feedback });

  return { system, prompt };
}

/** Prompt của lượt viết. */
export function writerPrompt({ context, picks, feedback }: { context: BulletinContext; picks: FootballPick[]; feedback: string }) {
  const { date, edition, upcoming } = context;
  const range = scriptWordRange(picks.length);
  const emphasisKey = EMPHASIS_KEYS[edition] ?? FootballPromptKey.EmphasisMorning;
  const system = promptText(FootballPromptKey.WriterSystem);
  const emphasis = promptText(emphasisKey);
  const rundownLines = picks.map((pick, index) => rundownLine({ pick, order: index + 1 }));
  const rundown = rundownLines.join("\n");
  const sources = sourceBlock({ context, picks });
  const scores = resultLines(scoredResults(context));
  const fixtures = fixtureLines(upcoming);
  const minWords = String(range.minWords);
  const maxWords = String(range.maxWords);
  const vars = { date, emphasis, minWords, maxWords, rundown, sources, results: scores, fixtures, feedback };
  const prompt = promptText(FootballPromptKey.WriterPrompt, vars);

  return { system, prompt };
}

/** Prompt viết lại đúng một đoạn. */
export function segmentPrompt({ context, picks, current, feedback }: SegmentBrief) {
  const system = promptText(FootballPromptKey.WriterSystem);
  const sources = sourceBlock({ context, picks });
  const scored = scoredResults(context);
  const results = resultLines(scored);
  const fixtures = fixtureLines(context.upcoming);
  const prompt = promptText(FootballPromptKey.SegmentPrompt, { sources, results, fixtures, current, feedback });

  return { system, prompt };
}

/** Hồ sơ cho lượt soát: dữ liệu báo, kết quả và lịch FPL; không kèm nhãn do AI đặt. */
export function factDossier({ context, picks }: { context: BulletinContext; picks: FootballPick[] }): string {
  const sources = sourceBlock({ context, picks });
  const matches = scoredResults(context);
  const scores = resultLines(matches);
  const fixtures = fixtureLines(context.upcoming);

  const results = `Kết quả đã xác nhận (mã nguồn ${FPL_SOURCE_ID}):\n${scores}`;
  const dossier = `${sources}\n\n${results}\n\nLịch Ngoại hạng Anh (mã nguồn ${FPL_SOURCE_ID}):\n${fixtures}`;

  return dossier;
}

/** Các nguồn được phép dẫn khi soát, đúng chữ mà hồ sơ soát đã đưa cho AI. */
export function evidenceSources({ context, picks }: { context: BulletinContext; picks: FootballPick[] }): EvidenceSource[] {
  const stories = picks.flatMap((pick) => pick.stories);
  const articles = stories.flatMap((story) => story.articles);
  const reports = articles.map(reportSource);
  const matches = scoredResults(context);
  const scores = resultLines(matches);
  const fixtures = fixtureLines(context.upcoming);
  const league = { id: FPL_SOURCE_ID, text: `${scores}\n${fixtures}` };

  return [...reports, league];
}

function reportSource(article: IdentifiedArticle): EvidenceSource {
  const posted = vietnamStamp(article.publishedAt);
  const report = articleText(article);
  const text = `${article.outlet}, đăng ${posted}: ${report}`;

  return { id: article.id, text };
}

/** Ngày phát và tên các báo: câu nào cũng được nhắc mà không cần dẫn. */
export function auditPreamble({ context, picks }: { context: BulletinContext; picks: FootballPick[] }): string {
  const outlets = picks.flatMap((pick) => pick.outlets);
  const header = bulletinHeader(context);

  const listed = outlets.join(", ");
  const preamble = `${header} ${listed}`;

  return preamble;
}

/** Prompt soát sự thật riêng của kênh bóng đá. */
export function footballReviewPrompt({ script, dossier }: { script: string; dossier: string }) {
  const system = promptText(FootballPromptKey.FactCheckSystem);
  const prompt = promptText(FootballPromptKey.FactCheckPrompt, { dossier, script });

  return { system, prompt };
}
