import { existsSync, readdirSync, readFileSync } from "node:fs";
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
  "pipeline/crew/film-editor.ts": ["film-editor", "technical-editor"],
  "pipeline/owner-return-edl.ts": ["technical-editor"],
  "pipeline/crew/analyst-job.ts": ["analyst"],
  "pipeline/crew/daily-brief.ts": ["producer"],
  "pipeline/crew/research-job.ts": ["researcher"],
  "pipeline/crew/retention-editor.ts": ["retention"],
};

/** Việc chạy provider trực tiếp (cần file ảnh) nhưng vẫn phải gắn nhãn thống kê bằng `withJob`. */
const EXPECTED_WITH_JOB: Record<string, string> = { "pipeline/crew/colorist.ts": "colorist" };

/** File đọc chuỗi AI của vai/job: không được còn đường cũ dù không tự gọi `generateJson`. */
const LEGACY_FREE_FILES = [...Object.keys(EXPECTED_JOBS), "pipeline/crew/pre-render.ts", "pipeline/crew/colorist.ts"];

/** Khái niệm cũ đã bị thay bằng `job`: không được xuất hiện lại ở nơi gọi AI. */
const FORBIDDEN_IN_CALL_SITES = [/\btask:\s*"/, /\bcrewRoutes\b/, /\bnoChargeRoutes\b/, /\broutesForWindow\b/, /window-routes/, /FALLBACK_PRODUCER_ROUTES/, /withUsageRole/];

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

  it.each(Object.entries(EXPECTED_WITH_JOB))("%s bọc lời gọi bằng withJob(%j)", (file, job) => {
    expect(readSource(file)).toContain(`withJob("${job}"`);
  });

  it("window-routes đã xoá (Film Editor dùng một chuỗi cho mọi cửa sổ)", () => {
    expect(existsSync(path.join(REPO_ROOT, "src/lib/crew/window-routes.ts"))).toBe(false);
  });

  it.each(LEGACY_FREE_FILES)("%s không còn task/crewRoutes/noChargeRoutes/routesForWindow", (file) => {
    const source = readSource(file);
    for (const pattern of FORBIDDEN_IN_CALL_SITES) expect(source, `${file} còn khớp ${pattern}`).not.toMatch(pattern);
  });
});

/** Khái niệm cũ (chuỗi theo task/vai/cửa sổ, chèn luna) đã bị xoá: không file production nào được nhắc lại. */
const REMOVED_SYMBOLS = ["crewRoutes", "primaryRouteLabel", "defaultRouting", "normalizeRouting", "PLAN_MODEL", "setTaskAiAction", "loadRouting", "routesForWindow", "noChargeRoutes", "withUsageRole"];

function listProductionSources(dir: string): string[] {
  return readdirSync(path.join(REPO_ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : listProductionSources(relative);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [relative] : [];
  });
}

describe("không còn ký hiệu cũ trong code production", () => {
  const sources = [...listProductionSources("src"), ...listProductionSources("pipeline")];
  it.each(REMOVED_SYMBOLS)("%s", (symbol) => {
    const offenders = sources.filter((file) => readSource(file).includes(symbol));
    expect(offenders).toEqual([]);
  });
});
