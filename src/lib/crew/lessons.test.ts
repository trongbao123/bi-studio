import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TextProvider } from "@/lib/ai/types";
import { directScript, storyboardPrompt } from "@/lib/story/storyboard";
import { lessonsFor, withCrewLessons } from "./lessons";

const { where, limit } = vi.hoisted(() => ({ where: vi.fn(), limit: vi.fn() }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({
      from: () => ({ where }),
    }),
  }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("DB_URL", "postgres://fixture");
  where.mockReturnValue({ orderBy: () => ({ limit }) });
});

afterEach(() => vi.unstubAllEnvs());

describe("lessonsFor", () => {
  it("loads the newest active and trial lessons for the requested role and channel", async () => {
    const rules = (status: string, count: number) =>
      Array.from({ length: count }, (_, index) => ({ rule: `${status} ${count - index}` }));
    limit
      .mockImplementationOnce(async (count: number) => rules("active", 7).slice(0, count))
      .mockImplementationOnce(async (count: number) => rules("trial", 4).slice(0, count));

    const lessons = await lessonsFor({ role: "writer", channel: "lich-su" });
    const dialect = new PgDialect();

    expect(where.mock.calls.map(([predicate]) => dialect.sqlToQuery(predicate).params)).toEqual([
      ["writer", "lich-su", "active"],
      ["writer", "lich-su", "trial"],
    ]);
    expect(lessons).toBe([
      "BÀI HỌC TỪ SỐ LIỆU (bắt buộc theo):",
      "- active 7", "- active 6", "- active 5", "- active 4", "- active 3",
      "- trial 4 (đang thử)", "- trial 3 (đang thử)", "- trial 2 (đang thử)",
    ].join("\n"));
  });

  it("returns an empty block if the role has no lessons", async () => {
    limit.mockResolvedValue([]);
    expect(await lessonsFor({ role: "seo", channel: "chuyen-doi" })).toBe("");
  });

  it("preserves the base prompt if the lesson query fails", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    limit.mockRejectedValue(new Error("database unavailable"));
    try {
      expect(await lessonsFor({ role: "seo", channel: "chuyen-doi" })).toBe("");
      expect(warning).toHaveBeenCalledWith(expect.stringContaining("seo/chuyen-doi"), "database unavailable");
    } finally {
      warning.mockRestore();
    }
  });

  it("returns an empty block if no database is configured", async () => {
    vi.stubEnv("DB_URL", undefined);
    vi.stubEnv("DATABASE_URL", undefined);
    expect(await lessonsFor({ role: "seo", channel: "chuyen-doi" })).toBe("");
    expect(where).not.toHaveBeenCalled();
  });
});

describe("withCrewLessons", () => {
  it("preserves the original prompt when the block is empty", () => {
    expect(withCrewLessons({ text: "luật gốc\n", lessons: "" })).toBe("luật gốc\n");
  });

  it("appends lessons without turning them into source evidence", () => {
    expect(withCrewLessons({ text: "luật gốc", lessons: "khuyên dùng cảnh cận" }))
      .toMatch(/^luật gốc\n\n[\s\S]*khuyên dùng cảnh cận$/);
  });
});

describe("history director request", () => {
  it("sends the applicable lesson alongside the base system prompt", async () => {
    limit.mockResolvedValueOnce([{ rule: "Mở đoạn hành quân bằng cảnh toàn." }]).mockResolvedValueOnce([]);
    const generateJson = vi.fn().mockResolvedValue({ scenes: [] });
    const provider = { generateJson } as unknown as TextProvider;
    const source = "Đội quân vượt sông.";
    const dossier = "Hồ sơ trận đánh.";
    const base = storyboardPrompt(source, dossier);

    await directScript(provider, source, dossier);

    expect(generateJson).toHaveBeenCalledWith(expect.objectContaining({
      system: expect.stringContaining("Mở đoạn hành quân bằng cảnh toàn."),
      prompt: base.prompt,
    }));
    expect(generateJson.mock.calls[0][0].system).toContain(base.system);
  });
});
