import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CREW_GOLDEN_CASES } from "./golden-cases/crew";
import type { GoldenCase } from "./golden-cases/golden-case";
import { LIFE_GOLDEN_CASES } from "./golden-cases/life";
import { PIPELINE_GOLDEN_CASES } from "./golden-cases/pipeline";
import { QC_GOLDEN_CASES } from "./golden-cases/qc";
import { STORY_GOLDEN_CASES } from "./golden-cases/story";
import { privateGoldenDir } from "./prompts-private-file";
import { runScript } from "./prompts-run";

/** Mọi mẫu golden của các nhóm. */
const ALL_CASES: GoldenCase[] = [...LIFE_GOLDEN_CASES, ...STORY_GOLDEN_CASES, ...PIPELINE_GOLDEN_CASES, ...CREW_GOLDEN_CASES, ...QC_GOLDEN_CASES];

/** Giá trị đi sau cờ `name` trong argv, rỗng nếu không có. */
function flagValue(name: string): string {
  const index = process.argv.indexOf(name);
  const value = process.argv[index + 1] ?? "";

  return index >= 0 ? value : "";
}

/** Các mẫu được chọn theo `--only <tiền tố tên>`. */
function selectedCases(): GoldenCase[] {
  const prefix = flagValue("--only");

  return ALL_CASES.filter(golden => golden.name.startsWith(prefix));
}

/** Ghi golden từ code HIỆN TẠI (chạy ở commit gốc, trước khi chuyển prompt sang DB). Không nạp pack. */
async function captureGolden(): Promise<void> {
  const dir = privateGoldenDir();
  mkdirSync(dir, { recursive: true });
  const cases = selectedCases();
  for (const golden of cases) writeFileSync(join(dir, `${golden.name}.txt`), await golden.run(), { mode: 0o600 });
  console.log(`prompts:golden --write ${cases.length} mẫu → ${dir}`);
}

/** So từng byte đầu ra hiện tại (pack nạp từ DB thật) với golden đã ghi; sai một byte là FAIL. */
async function compareGolden(): Promise<void> {
  const { loadPromptPack } = await import("@/lib/prompts/store");
  await loadPromptPack({ fresh: true });
  const dir = privateGoldenDir();
  const cases = selectedCases();
  const failed: string[] = [];
  for (const golden of cases) {
    const file = join(dir, `${golden.name}.txt`);
    const expected = existsSync(file) ? readFileSync(file) : undefined;
    const actual = Buffer.from(await golden.run());
    if (!expected || !actual.equals(expected)) failed.push(golden.name);
  }
  console.log(`prompts:golden --check ${cases.length - failed.length}/${cases.length} byte-equal`);
  for (const name of failed) console.log(`  FAIL: ${name}`);
  if (failed.length) throw new Error("golden không khớp");
}

/** Cờ `--write`: ghi golden thay vì so sánh. */
const isCapture = process.argv.includes("--write");
/** Tác vụ chạy theo cờ. */
const task = isCapture ? captureGolden : compareGolden;

runScript(task);
