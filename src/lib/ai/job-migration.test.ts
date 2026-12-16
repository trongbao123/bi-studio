import { describe, expect, it } from "vitest";
import { jobById } from "./jobs";
import {
  effectiveChainAfter, effectiveChainBefore, formatMigrationReport, legacyRoleToJob, LEGACY_AI_ROUTING_KEY, planJobMigration, type LegacyRouteSnapshot,
} from "./job-migration";
import type { Route } from "./routing";

const NEON: Route = { provider: "gemini-cli", model: "gemini-4-neon-high" };
const CARBON: Route = { provider: "gemini-cli", model: "gemini-4-carbon-medium" };
const CODEX: Route = { provider: "codex-cli", model: "" };
const OPUS: Route = { provider: "claude-cli", model: "opus" };
const ASTRA: Route = { provider: "codex-cli", model: "gpt-6.2-astra" };
const OPENROUTER: Route = { provider: "openrouter", model: "google/gemma-4-31b-it:free" };
const ANTHROPIC_API: Route = { provider: "anthropic", model: "claude-opus-5-5" };

/** Dữ liệu giống DB thật ngày 13/12: ai_routing có Opus + API trả phí; crew_overrides = writer + video-artist enabled. */
const REAL_SNAPSHOT: LegacyRouteSnapshot = {
  aiRouting: {
    story: [OPUS, ASTRA, ANTHROPIC_API], summary: [OPUS, ASTRA, ANTHROPIC_API], meta: [OPUS, ASTRA, ANTHROPIC_API],
    scenes: [{ provider: "claude-cli", model: "sonnet" }, ASTRA, ANTHROPIC_API],
  },
  crewOverrides: { writer: { models: [NEON, CARBON, CODEX] }, "video-artist": { enabled: true } },
  jobRoutes: null,
};

describe("legacyRoleToJob", () => {
  it("vai có việc văn bản thì ra việc chính; vai không có việc AI hoặc không còn trong sổ thì null", () => {
    expect(legacyRoleToJob("writer")).toBe("writer");
    expect(legacyRoleToJob("critic")).toBe("script-critic");
    expect(legacyRoleToJob("film-editor")).toBe("film-editor");
    expect(legacyRoleToJob("video-artist")).toBeNull();
    expect(legacyRoleToJob("vai-khong-con")).toBeNull();
  });
});

describe("planJobMigration (AC-10)", () => {
  it("(a) historical writer chain remains an explicit override after defaults gain Opus", () => {
    const plan = planJobMigration(REAL_SNAPSHOT);
    expect(plan.overrides).toEqual({ writer: [NEON, CARBON, CODEX] });
    expect(plan.report.find((line) => line.item === "writer")).toMatchObject({ action: "giữ", detail: expect.stringContaining("ghi đè khác mặc định") });
  });

  it("(b) writer khác mặc định (thêm route) thì giữ nguyên trong overrides.writer, bỏ route trả phí", () => {
    const plan = planJobMigration({ ...REAL_SNAPSHOT, crewOverrides: { writer: { models: [NEON, CODEX, OPENROUTER] } } });
    expect(plan.overrides.writer).toEqual([NEON, CODEX]);
    expect(plan.report.some((line) => line.item === "writer" && line.detail.includes("openrouter"))).toBe(true);
  });

  it("(c) ai_routing 4 task không sinh override; báo bỏ kèm route Opus và API trả phí", () => {
    const plan = planJobMigration({ ...REAL_SNAPSHOT, crewOverrides: {} });
    for (const task of ["story", "summary", "meta", "scenes"]) {
      const line = plan.report.find((entry) => entry.item === `${LEGACY_AI_ROUTING_KEY}.${task}`);
      expect(line).toMatchObject({ action: "bỏ" });
      expect(line?.detail).toContain("API trả phí");
    }
    expect(plan.report.find((entry) => entry.item === `${LEGACY_AI_ROUTING_KEY}.story`)?.detail).toContain("Opus");
    expect(Object.keys(plan.overrides)).toEqual([]);
  });

  it("(d) models của vai khác ánh xạ qua legacyRoleToJob; bỏ route vi phạm chính sách và báo", () => {
    const plan = planJobMigration({
      ...REAL_SNAPSHOT,
      crewOverrides: { critic: { models: [OPUS, CARBON] }, colorist: { models: [CARBON, CODEX] }, "film-editor": { models: [OPUS, ASTRA] } },
    });
    expect(plan.overrides["script-critic"]).toEqual([CARBON]);
    expect(plan.overrides.colorist).toBeUndefined();
    expect(plan.overrides["film-editor"]).toEqual([OPUS, ASTRA]);
    expect(plan.report.some((line) => line.item === "critic" && line.detail.includes("Opus"))).toBe(true);
    expect(plan.report.some((line) => line.item === "colorist" && line.detail.includes("codex-cli"))).toBe(true);
  });

  it("(d2) vai không còn trong sổ nhân sự được báo bỏ", () => {
    const plan = planJobMigration({ ...REAL_SNAPSHOT, crewOverrides: { "vai-cu": { models: [CODEX] } } });
    expect(plan.report.find((line) => line.item === "vai-cu")).toMatchObject({ action: "bỏ" });
    expect(plan.overrides).toEqual({});
  });

  it("(e) enabled và limit ở crew_overrides được giữ, chỉ models bị xoá", () => {
    const plan = planJobMigration({ ...REAL_SNAPSHOT, crewOverrides: { writer: { models: [NEON, CODEX], enabled: true }, "video-artist": { enabled: true, limit: 4 } } });
    expect(plan.crewOverridesAfter).toEqual({ writer: { enabled: true }, "video-artist": { enabled: true, limit: 4 } });
  });

  it("(f) idempotent: chạy lần 2 trên kết quả lần 1 không đổi gì", () => {
    const first = planJobMigration({ ...REAL_SNAPSHOT, crewOverrides: { writer: { models: [NEON, CODEX, OPENROUTER] }, "video-artist": { enabled: true } } });
    expect(first.changed).toBe(true);
    const second = planJobMigration({ aiRouting: REAL_SNAPSHOT.aiRouting, crewOverrides: first.crewOverridesAfter, jobRoutes: first.overrides });
    expect(second.overrides).toEqual(first.overrides);
    expect(second.crewOverridesAfter).toEqual(first.crewOverridesAfter);
    expect(second.changed).toBe(false);
  });

  it("override đã có ở ai_job_routes (từ web mới) thắng dữ liệu cũ", () => {
    const plan = planJobMigration({ ...REAL_SNAPSHOT, crewOverrides: { writer: { models: [NEON, CODEX, OPENROUTER] } }, jobRoutes: { writer: [CODEX] } });
    expect(plan.overrides.writer).toEqual([CODEX]);
  });

  it("(g) writer: chuỗi hiệu lực trước = sau khi migrate (dữ liệu thật)", () => {
    const plan = planJobMigration(REAL_SNAPSHOT);
    expect(effectiveChainBefore("writer", REAL_SNAPSHOT)).toEqual(effectiveChainAfter("writer", plan.overrides));
    expect(effectiveChainAfter("writer", plan.overrides)).toEqual([NEON, CARBON, CODEX]);
    expect(effectiveChainAfter("writer", plan.overrides)).not.toEqual(jobById("writer").chain);
  });

  it("(g2) migrate không lặng lẽ đổi chuỗi hiệu lực của vai chỉ có route hợp lệ", () => {
    const snapshot = { ...REAL_SNAPSHOT, crewOverrides: { writer: { models: [NEON, CODEX] } } };
    const plan = planJobMigration(snapshot);
    expect(effectiveChainBefore("writer", snapshot)).toEqual([NEON, CODEX]);
    expect(effectiveChainAfter("writer", plan.overrides)).toEqual([NEON, CODEX]);
  });
});

describe("formatMigrationReport", () => {
  it("in từng dòng 'mục — hành động — chi tiết' và tổng kết có đổi gì không", () => {
    const text = formatMigrationReport(planJobMigration(REAL_SNAPSHOT));
    expect(text).toContain("writer");
    expect(text).toContain("giữ");
    expect(text).toMatch(/Không có gì cần ghi|Sẽ ghi/);
  });
});
