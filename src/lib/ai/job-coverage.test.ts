import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AI_JOB_IDS, isAiJobId, jobById } from "./jobs";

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

/** Việc chạy provider trực tiếp (cần file ảnh) nhưng vẫn phải ghi thống kê theo job bằng `recordProviderCall`. */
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

  it.each(Object.entries(EXPECTED_WITH_JOB))("%s bọc lời gọi bằng recordProviderCall(job %j)", (file, job) => {
    const source = readSource(file);
    expect(source).toContain("recordProviderCall(");
    expect(source).toContain(`job: "${job}"`);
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

const ALL_SOURCES = [...listProductionSources("src"), ...listProductionSources("pipeline")];
const sourceText = new Map(ALL_SOURCES.map((file) => [file, readSource(file)]));
const filesMatching = (pattern: RegExp, except: readonly string[] = []) => ALL_SOURCES.filter((file) => !except.includes(file) && pattern.test(sourceText.get(file)!));

/** Ký hiệu/đường cũ bị cấm tuyệt đối (AC-3..AC-6): không route trả phí, không luna tự chèn, không giọng Gemini, không khoá ai_routing. */
const FORBIDDEN_PATTERNS: { name: string; pattern: RegExp; allowIn?: string[] }[] = [
  { name: "window-routes", pattern: /window-routes/ },
  { name: "HISTORY_GEMINI_VOICE", pattern: /HISTORY_GEMINI_VOICE/ },
  { name: "speak( / speakTurns( (giọng Gemini TTS)", pattern: /\bspeak\(|\bspeakTurns\(/ },
  { name: "ROUTING_KEY của ai_routing cũ", pattern: /\bROUTING_KEY\b/ },
  { name: "route luna do router tự chèn", pattern: /gpt-6-luna/, allowIn: ["src/lib/ai/routing.ts", "src/lib/ai/cli.ts"] },
];

describe("quét tĩnh: ký hiệu cấm", () => {
  it.each(FORBIDDEN_PATTERNS)("không còn $name", ({ pattern, allowIn = [] }) => {
    expect(filesMatching(pattern, allowIn)).toEqual([]);
  });

  it("router (index.ts) không nhắc luna nên không thể tự chèn", () => {
    expect(sourceText.get("src/lib/ai/index.ts")).not.toMatch(/luna/);
  });
});

describe("quét tĩnh: literal job", () => {
  const literalJobs = (file: string) => [...sourceText.get(file)!.matchAll(/\bjob:\s*"([a-z-]+)"/g)].map((match) => match[1]);

  it("mọi literal job: ở nguồn production đều thuộc AI_JOB_IDS", () => {
    const unknown = ALL_SOURCES.flatMap((file) => literalJobs(file).filter((job) => !isAiJobId(job)).map((job) => `${file}: "${job}"`));
    expect(unknown).toEqual([]);
  });

  it("mỗi job văn bản có ít nhất một nơi gọi khai literal (không có việc mồ côi)", () => {
    const declared = new Set(ALL_SOURCES.flatMap(literalJobs));
    const orphans = AI_JOB_IDS.filter((job) => jobById(job).kind === "text" && !declared.has(job));
    expect(orphans).toEqual([]);
  });
});

/** Chỉ các file này được gọi `providerFor(` trực tiếp: chẩn đoán kết nối, đọc video bằng file, chỉnh màu cần ảnh — không phải job qua router. */
const DIRECT_PROVIDER_FILES = ["src/lib/ai/index.ts", "pipeline/ai-check.ts", "src/app/actions.ts", "src/lib/ai/gemini-video.ts", "pipeline/crew/colorist.ts"];

/** CLI entry không gọi AI nên được giữ `process.exit` trần. */
const PLAIN_EXIT_FILES = ["pipeline/ai-check.ts", "pipeline/youtube-ai-label.ts"];

describe("quét tĩnh: đường gọi AI và thoát tiến trình", () => {
  it("chỉ file trong danh sách được gọi providerFor( trực tiếp", () => {
    expect(filesMatching(/\bproviderFor\(/, DIRECT_PROVIDER_FILES)).toEqual([]);
  });

  it("mọi điểm vào CLI chờ ghi thống kê (exitWhenUsageSettled) thay vì process.exit trần", () => {
    expect(filesMatching(/\bprocess\.exit\(/, [...PLAIN_EXIT_FILES, "src/lib/ai/job-usage.ts"])).toEqual([]);
    for (const file of ["pipeline/render.ts", "pipeline/daily.ts", "pipeline/life-short-backfill.ts"]) {
      expect(sourceText.get(file), file).toContain("exitWhenUsageSettled(");
    }
  });
});
