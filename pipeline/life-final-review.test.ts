import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIFE_BODY_CHANNEL_CTA } from "@/lib/story/life-anti-template";

describe("elder release regressions", () => {
  it("accepts a household doorbell and detects a channel notification request", () => {
    expect(LIFE_BODY_CHANNEL_CTA.test("Tôi bấm chuông nhà con gái.")).toBe(false);
    expect(LIFE_BODY_CHANNEL_CTA.test("Nhớ nhấn chuông thông báo.")).toBe(true);
  });

  it("routes workflow dry-run away from the migrating render job", () => {
    const workflow = readFileSync(".github/workflows/render.yml", "utf8");
    const jobs = workflow.split(/^  render:$/m);
    expect(jobs[0]).toContain("lifeelder:preview --dry-run");
    expect(jobs[0]).not.toContain("scripts/migrate.mjs");
    expect(jobs[1]).toContain("inputs.video_id != 'lifeelderrewrite:dry-run'");
  });
});
