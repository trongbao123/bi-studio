import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { textProvider } from "@/lib/ai";
import type { FootballPick } from "@/lib/football/editorial";
import { footballDataBlock } from "@/lib/football/editorial-text";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { FOOTBALL_PROMPT_SPECS } from "@/lib/prompts/registry/football";
import { installPromptPack } from "@/lib/prompts/store";
import { privatePackPath, readPrivatePack } from "../scripts/prompts-private-file";
import { collectFootballNews } from "./football-news";
import { footballScriptInputs, produceFootballScript, type FootballScriptOutcome } from "./football-script";

const PROMPTS_FILE = "football-prompts.json";
const MS_PER_SECOND = 1000;

function pickRows({ pick, order }: { pick: FootballPick; order: number }): string {
  const { id, storyIds, headline, transfer, sensitivity, outlets, evidence, notes } = pick;
  const quotes = evidence.map(({ articleId, quote }) => `    [${articleId}] "${quote}"`);
  const flags = notes.map((note) => `    ! ${note}`);
  const merged = storyIds.join("+");
  const outletList = outlets.join(", ");
  const head = `${order}. ${id} (${merged}) | ${transfer} | ${sensitivity} | ${outletList} | ${headline}`;
  const rows = [head, ...quotes, ...flags];

  return rows.join("\n");
}

function decisionTable({ picks, rejected, skipped }: FootballScriptOutcome): string {
  const chosen = picks.map((pick, index) => pickRows({ pick, order: index + 1 }));
  const refused = rejected.map(({ storyIds, reason }) => `CODE LOẠI ${storyIds.join("+")}: ${reason}`);
  const passed = skipped.map(({ storyId, reason, articleId, quote }) => `AI BỎ ${storyId}: ${reason} [${articleId}] "${quote}"`);
  const rows = [...chosen, ...refused, ...passed];

  return rows.join("\n");
}

function scriptText({ title, segments }: FootballScriptOutcome): string {
  const blocks = segments.map(({ kind, storyIds, text }) => `## ${kind} ${storyIds.join("+")}\n${text}`);
  const parts = [`# ${title}`, ...blocks];

  return parts.join("\n\n");
}

function readEdition(): { date: string; edition: FootballEdition } {
  const [date, editionText] = process.argv.slice(2);
  const edition = Object.values(FootballEdition).find((value) => value === editionText);
  if (!date || !edition) {
    throw new Error("Cách dùng: football-script-cli.ts <YYYY-MM-DD> <sang|toi>");
  }

  return { date, edition };
}

function saveReport(files: Record<string, string>): string {
  const prefix = join(tmpdir(), "football-script-");
  const folder = mkdtempSync(prefix);
  for (const [name, text] of Object.entries(files)) {
    const target = join(folder, name);
    writeFileSync(target, `${text}\n`);
  }

  return folder;
}

async function produceFromLiveNews() {
  const { date, edition } = readEdition();
  const promptsPath = join(dirname(privatePackPath()), PROMPTS_FILE);
  installPromptPack(readPrivatePack(promptsPath), FOOTBALL_PROMPT_SPECS);
  const news = await collectFootballNews({ date, edition, used: [] });
  const inputs = footballScriptInputs(news);
  const ai = textProvider();
  const authorize = async () => undefined;
  const outcome = await produceFootballScript({ date, edition, ...inputs, ai, authorize });

  return { outcome, inputs, model: ai.lastModel };
}

async function printFootballScript(): Promise<void> {
  delete process.env.DATABASE_URL;
  delete process.env.DB_URL;
  const started = performance.now();
  const { outcome, inputs, model } = await produceFromLiveNews();
  const elapsed = performance.now() - started;
  const seconds = Math.round(elapsed / MS_PER_SECOND);
  const { status, words, calls, issues, warnings } = outcome;
  const { stories, results, upcoming } = inputs;
  const summary = { status, words, calls, issues, warnings, seconds, model, stories: stories.length };
  const fplText = JSON.stringify({ results, upcoming }, null, 1);
  const script = scriptText(outcome);
  const decisions = decisionTable(outcome);
  const summaryText = JSON.stringify(summary, null, 1);
  const dossier = `${footballDataBlock(stories)}\n\n${fplText}`;
  const folder = saveReport({ "kich-ban.txt": script, "bang-quyet-dinh.txt": decisions, "ho-so.txt": dossier, "tom-tat.json": summaryText });

  console.log(`${decisions}\n\n${script}\n\n${summaryText}\nThư mục: ${folder}`);
}

void printFootballScript();
