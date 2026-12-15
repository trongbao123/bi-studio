import { spawnSync } from "node:child_process";
import type { PromptValue } from "@/lib/prompts/store";
import { GIT_GREP_MAX_BUFFER_BYTES, PROMPT_WINDOW_CHARS, PROMPT_WINDOW_MIN_ITEM_CHARS, PROMPT_WINDOW_STEP_CHARS } from "./prompts-leak-check.constant";
import { readPrivateLifeMetaPlaybook, readPrivatePack } from "./prompts-private-file";

/** Một dòng prompt kèm cờ phần tử list (list ngắn vẫn được soi nguyên). */
type PromptLine = {
  /** Nội dung dòng. */
  text: string;
  /** Dòng thuộc phần tử của `list`. */
  isListItem: boolean;
};

/** Các đoạn của một dòng cần soi: cửa sổ trượt nếu dài, nguyên dòng nếu là phần tử list đủ dài. */
function windowsOf(line: PromptLine): string[] {
  const trimmed = line.text.trim();
  const lastStart = trimmed.length - PROMPT_WINDOW_CHARS;
  if (lastStart < 0) return line.isListItem && trimmed.length >= PROMPT_WINDOW_MIN_ITEM_CHARS ? [trimmed] : [];

  const stepCount = Math.ceil(lastStart / PROMPT_WINDOW_STEP_CHARS) + 1;
  const starts = Array.from({ length: stepCount }, (_slot, index) => Math.min(index * PROMPT_WINDOW_STEP_CHARS, lastStart));

  return starts.map(start => trimmed.slice(start, start + PROMPT_WINDOW_CHARS));
}

/** Các dòng của một khoá pack. */
function linesOf(value: PromptValue): PromptLine[] {
  const sources = "t" in value ? [value.t] : value.list;
  const isListItem = "list" in value;

  return sources.flatMap(source => source.split("\n").map(text => ({ text, isListItem })));
}

/** Mọi mẫu cần tìm trong repo, lấy từ file pack private. */
function collectPatterns(): string[] {
  const patterns = new Set<string>();
  for (const value of Object.values(readPrivatePack())) {
    for (const line of linesOf(value)) windowsOf(line).forEach(window => patterns.add(window));
  }

  const playbook = readPrivateLifeMetaPlaybook();
  const privateText = [playbook.titleRules, playbook.descriptionRules, playbook.thumbnailRules];
  for (const example of playbook.examples) {
    if (example.id) patterns.add(example.id);
    const channel = example.channel?.trim();
    if (channel) {
      patterns.add(channel);
    }
    for (const titleLine of example.title.split("\n")) {
      const title = titleLine.trim();
      if (title) {
        patterns.add(title);
        patterns.add(title.slice(0, PROMPT_WINDOW_MIN_ITEM_CHARS));
      }
    }
    privateText.push(example.title, example.description);
  }
  for (const text of privateText) {
    for (const line of linesOf({ t: text })) windowsOf(line).forEach(window => patterns.add(window));
  }

  return [...patterns];
}

/** Tên file tracked (ở `revision` nếu có) chứa đoạn prompt; chỉ trả tên file, không có nội dung khớp. */
function findLeaks(patterns: string[], revision: string | undefined): string[] {
  const patternLines = patterns.join("\n") + "\n";
  const revisionArgs = revision ? [revision] : [];
  const grep = spawnSync("git", ["grep", "-l", "-F", "-f", "-", ...revisionArgs], { input: patternLines, encoding: "utf8", maxBuffer: GIT_GREP_MAX_BUFFER_BYTES });
  const grepFailed = grep.status !== 0 && grep.status !== 1;
  if (grepFailed) throw new Error(`git grep lỗi: ${grep.stderr.slice(0, 200)}`);

  const files = grep.stdout.split("\n").filter(Boolean);

  return files;
}

/** AC-4: không file tracked nào chứa đoạn ≥40 ký tự của template/list item. Thoát 1 nếu có rò. */
function main(): void {
  const revisionIndex = process.argv.indexOf("--rev");
  const revisionValue = process.argv[revisionIndex + 1];
  const revision = revisionIndex >= 0 ? revisionValue : undefined;
  const patterns = collectPatterns();
  const leaks = findLeaks(patterns, revision);
  const where = revision ? ` @${revision}` : "";
  console.log(`prompts:leak-check ${patterns.length} mẫu, ${leaks.length} file rò${where}`);
  for (const file of leaks) console.log(`  RÒ: ${file}`);
  const exitCode = leaks.length ? 1 : 0;
  process.exit(exitCode);
}

main();
