import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isAiJobId } from "./jobs";

const REPO_ROOT = path.resolve(__dirname, "../../..");

/** Nơi gọi AI văn bản → các job mà file đó phải khai (literal `job: "x"`). */
const EXPECTED_JOBS: Record<string, string[]> = {
  "pipeline/prompts.ts": ["seo", "scene-prompts"],
  "pipeline/history-meta.ts": ["seo"],
  "pipeline/episode.ts": ["seo"],
  "pipeline/compile.ts": ["seo"],
  "pipeline/clips.ts": ["seo"],
  "pipeline/short-backfill.ts": ["seo"],
  "pipeline/rethumb.ts": ["seo"],
  "pipeline/life-rethumb.ts": ["seo"],
  "pipeline/companion-export.ts": ["seo"],
  "src/lib/seo-optimize.ts": ["seo"],
  "pipeline/description.ts": ["summary"],
  "pipeline/trends.ts": ["trend-analyst"],
  "pipeline/i2v.ts": ["scene-prompts"],
  "pipeline/life-reference.ts": ["reference-analyst"],
  "pipeline/voice-cast.ts": ["voice-cast"],
  "pipeline/render.ts": ["hook-line-picker"],
};

/** Khái niệm cũ đã bị thay bằng `job`: không được xuất hiện lại ở nơi gọi AI. */
const FORBIDDEN_IN_CALL_SITES = [/\btask:\s*"/, /\bcrewRoutes\b/, /\bnoChargeRoutes\b/];

const readSource = (file: string) => readFileSync(path.join(REPO_ROOT, file), "utf8");
const jobLiteralsIn = (source: string) => [...source.matchAll(/\bjob:\s*"([a-z-]+)"/g)].map((match) => match[1]);

describe("nơi gọi AI khai đúng job", () => {
  it.each(Object.entries(EXPECTED_JOBS))("%s khai %j", (file, jobs) => {
    const declared = jobLiteralsIn(readSource(file));
    for (const job of jobs) expect(declared, `${file} thiếu job "${job}"`).toContain(job);
  });

  it.each(Object.keys(EXPECTED_JOBS))("%s chỉ khai job có trong AI_JOBS", (file) => {
    for (const job of jobLiteralsIn(readSource(file))) expect(isAiJobId(job), `${file}: job lạ "${job}"`).toBe(true);
  });

  it.each(Object.keys(EXPECTED_JOBS))("%s không còn task/crewRoutes/noChargeRoutes", (file) => {
    const source = readSource(file);
    for (const pattern of FORBIDDEN_IN_CALL_SITES) expect(source, `${file} còn khớp ${pattern}`).not.toMatch(pattern);
  });
});
