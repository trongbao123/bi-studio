import { FootballPromptKey } from "../prompts/enums/FootballPromptKey.enum";
import { absentPromptKeys, PromptPackError, promptText } from "../prompts/store";
import { VN_KICKOFF_FORMAT } from "./constants/script.constant";
import type { FootballPick } from "./editorial";
import { footballDataBlock } from "./editorial-text";
import { FootballEdition } from "./enums/FootballEdition.enum";
import type { PremierLeagueFixture, PremierLeagueResult } from "./fixtures";
import { scriptWordRange } from "./script";
import type { FootballStory } from "./stories";

/** Một khung bản tin cần viết. */
export interface BulletinContext {
  date: string;
  edition: FootballEdition;
  results: readonly PremierLeagueResult[];
  upcoming: readonly PremierLeagueFixture[];
}

interface EditorialBrief {
  date: string;
  edition: FootballEdition;
  stories: FootballStory[];
  feedback: string;
}

const EMPHASIS_KEYS: Readonly<Partial<Record<FootballEdition, FootballPromptKey>>> = {
  [FootballEdition.MORNING]: FootballPromptKey.EmphasisMorning,
  [FootballEdition.EVENING]: FootballPromptKey.EmphasisEvening,
};
const KICKOFF_FORMAT = new Intl.DateTimeFormat("vi-VN", VN_KICKOFF_FORMAT);
const NOTHING = "(không có)";

/** Chặn sớm trước lượt AI đầu: thiếu khoá bóng đá hoặc khung chưa hỗ trợ thì ném lỗi. */
export function assertBulletinPrompts(edition: FootballEdition): void {
  if (!EMPHASIS_KEYS[edition]) {
    throw new Error(`Khung "${edition}" chưa viết được: tập hài làm ở lát sau.`);
  }

  const keys = Object.values(FootballPromptKey);
  const missing = absentPromptKeys(keys);
  const missingList = missing.join(", ");
  if (missingList) {
    throw new PromptPackError(`Kho prompt thiếu khoá bóng đá: ${missingList}`, { missing });
  }
}

function resultLines(results: readonly PremierLeagueResult[]): string {
  const lines = results.map(({ home, away, homeScore, awayScore }) => `${home} ${homeScore}-${awayScore} ${away} (đã kết thúc)`);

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

function rundownLine({ pick, order }: { pick: FootballPick; order: number }): string {
  const { id, storyIds, transfer, sensitivity, outlets } = pick;
  const mergedIds = storyIds.join(", ");
  const merged = storyIds.length > 1 ? ` (gộp ${mergedIds})` : "";
  const outletList = outlets.join(", ");

  const line = `${order}. Mã tin ${id}${merged} | chuyển nhượng: ${transfer} | nhạy cảm: ${sensitivity} | báo: ${outletList}`;

  return line;
}

function rundownLines(picks: FootballPick[]): string {
  const lines = picks.map((pick, index) => rundownLine({ pick, order: index + 1 }));

  return lines.join("\n");
}

/** Prompt của lượt biên tập. */
export function editorialPrompt({ date, edition, stories, feedback }: EditorialBrief) {
  const system = promptText(FootballPromptKey.EditorialSystem);
  const newsBlock = footballDataBlock(stories);
  const prompt = promptText(FootballPromptKey.EditorialPrompt, { edition, date, stories: newsBlock, feedback });

  return { system, prompt };
}

/** Prompt của lượt viết. */
export function writerPrompt({ context, picks, feedback }: { context: BulletinContext; picks: FootballPick[]; feedback: string }) {
  const { date, edition, results, upcoming } = context;
  const { minWords, maxWords } = scriptWordRange(picks.length);
  const stories = picks.flatMap((pick) => pick.stories);
  const emphasisKey = EMPHASIS_KEYS[edition] ?? FootballPromptKey.EmphasisMorning;
  const system = promptText(FootballPromptKey.WriterSystem);
  const emphasis = promptText(emphasisKey);
  const rundown = rundownLines(picks);
  const sources = footballDataBlock(stories);
  const scores = resultLines(results);
  const fixtures = fixtureLines(upcoming);
  const floor = String(minWords);
  const ceiling = String(maxWords);
  const vars = { date, emphasis, minWords: floor, maxWords: ceiling, rundown, sources, results: scores, fixtures, feedback };
  const prompt = promptText(FootballPromptKey.WriterPrompt, vars);

  return { system, prompt };
}

/** Hồ sơ cho lượt soát: thứ tự phát, dữ liệu báo, kết quả và lịch FPL. */
export function factDossier({ context, picks }: { context: BulletinContext; picks: FootballPick[] }): string {
  const { results, upcoming } = context;
  const stories = picks.flatMap((pick) => pick.stories);
  const rundown = rundownLines(picks);
  const newsBlock = footballDataBlock(stories);
  const scores = resultLines(results);
  const fixtures = fixtureLines(upcoming);

  return `${rundown}\n\n${newsBlock}\n\nKết quả Ngoại hạng Anh (FPL):\n${scores}\n\nLịch Ngoại hạng Anh (FPL):\n${fixtures}`;
}

/** Prompt soát sự thật riêng của kênh bóng đá. */
export function factPrompt({ script, dossierText }: { script: string; dossierText: string }) {
  const system = promptText(FootballPromptKey.FactCheckSystem);
  const prompt = promptText(FootballPromptKey.FactCheckPrompt, { dossier: dossierText, script });

  return { system, prompt };
}
