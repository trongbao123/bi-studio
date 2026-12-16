import { describe, expect, it } from "vitest";
import { AI_JOB_IDS, AI_JOBS, isAiJobId, jobById, type AiJobId } from "./jobs";
import type { Route } from "./routing";

const OPUS: Route = { provider: "claude-cli", model: "opus" };
const SONNET: Route = { provider: "claude-cli", model: "sonnet" };
const ASTRA: Route = { provider: "codex-cli", model: "gpt-6.2-astra" };
const CODEX: Route = { provider: "codex-cli", model: "" };
const GEMINI: Route = { provider: "gemini-cli", model: "gemini-4-carbon-medium" };
const WRITER_HIGH: Route = { provider: "gemini-cli", model: "gemini-4-neon-high" };

const OPUS_ALLOWED: AiJobId[] = ["writer", "director", "story-architect", "outline", "hook", "script-doctor", "film-editor", "film-director"];
const METERED = ["anthropic", "openai", "gemini", "openrouter"];

const defaultChainOf = (id: AiJobId) => jobById(id).chain;

describe("AI_JOBS bảng chủ kênh 13/12", () => {
  it.each<[AiJobId, Route[]]>([
    ["director", [OPUS, ASTRA]],
    ["story-architect", [OPUS, ASTRA]],
    ["story-bible", [SONNET, GEMINI]],
    ["outline", [OPUS, ASTRA]],
    ["writer", [WRITER_HIGH, GEMINI, OPUS, CODEX]],
    ["hook", [OPUS, ASTRA]],
    ["script-doctor", [OPUS, ASTRA]],
    ["fact-check", [GEMINI, CODEX]],
    ["summary", [GEMINI, SONNET]],
    ["seo", [CODEX, GEMINI]],
    ["film-director", [ASTRA, OPUS]],
    ["film-editor", [ASTRA, OPUS]],
    ["technical-editor", [CODEX, SONNET]],
  ])("%s có chuỗi mặc định đúng thứ tự", (id, chain) => {
    expect(defaultChainOf(id)).toEqual(chain);
    expect(jobById(id).kind).toBe("text");
  });

  it.each<AiJobId>(["voice", "video-qc", "render"])("%s là việc local, không có route văn bản", (id) => {
    expect(jobById(id).kind).toBe("local");
    expect(defaultChainOf(id)).toEqual([]);
  });

  it("voice và video-qc khai engine local cố định", () => {
    expect(jobById("voice").localEngine).toBe("VieNeu-TTS");
    expect(jobById("video-qc").localEngine).toMatch(/Qwen3-VL-2B/);
  });

  it("việc phụ theo brief mục 4", () => {
    expect(defaultChainOf("script-critic")).toEqual([CODEX, GEMINI]);
    expect(defaultChainOf("voice-cast")).toEqual([GEMINI, CODEX]);
    expect(defaultChainOf("producer")).toEqual([CODEX, GEMINI]);
    expect(defaultChainOf("colorist")).toEqual([GEMINI]);
    expect(defaultChainOf("retention").some(({ provider }) => provider === "gemini-cli")).toBe(false);
    expect(jobById("retention").allowedProviders).not.toContain("gemini-cli");
    expect(jobById("colorist").allowedProviders).toEqual(["gemini-cli"]);
  });

  it("đúng 29 việc, mỗi id khớp khoá bảng", () => {
    expect(AI_JOB_IDS).toHaveLength(29);
    expect(new Set(AI_JOB_IDS).size).toBe(29);
  });

  it("không route Opus (hay claude-cli thiếu model) ở việc ngoài allowOpus", () => {
    for (const id of AI_JOB_IDS) {
      const hasOpus = defaultChainOf(id).some((r) => r.provider === "claude-cli" && (r.model === "" || /opus/i.test(r.model)));
      expect(hasOpus && !jobById(id).allowOpus, id).toBe(false);
    }
    expect(AI_JOB_IDS.filter((id) => jobById(id).allowOpus).sort()).toEqual([...OPUS_ALLOWED].sort());
  });

  it("không route trả phí và không claude-cli thiếu model ở chuỗi mặc định", () => {
    for (const id of AI_JOB_IDS) {
      for (const route of defaultChainOf(id)) {
        expect(METERED, id).not.toContain(route.provider);
        if (route.provider === "claude-cli") expect(route.model, id).not.toBe("");
      }
    }
  });

  it("film-director và film-editor có Astra đầu chuỗi", () => {
    expect(defaultChainOf("film-director")[0]).toEqual(ASTRA);
    expect(defaultChainOf("film-editor")[0]).toEqual(ASTRA);
  });

  it("mọi việc có nhãn tiếng Việt và nhóm", () => {
    const groups = ["content", "production", "post", "growth", "engineering"];
    for (const id of AI_JOB_IDS) {
      expect(jobById(id).label.length, id).toBeGreaterThan(2);
      expect(groups, id).toContain(jobById(id).group);
      expect(AI_JOBS[id]).toBe(jobById(id));
    }
  });
});

describe("isAiJobId", () => {
  it("nhận id có trong bảng, từ chối task cũ và kiểu lạ", () => {
    expect(isAiJobId("seo")).toBe(true);
    expect(isAiJobId("story")).toBe(false);
    expect(isAiJobId(undefined)).toBe(false);
    expect(isAiJobId("toString")).toBe(false);
  });
});
