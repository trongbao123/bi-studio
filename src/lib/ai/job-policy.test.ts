import { describe, expect, it } from "vitest";
import { isRouteAllowedForJob } from "./job-policy";
import type { Route } from "./routing";

const OPUS: Route = { provider: "claude-cli", model: "opus" };
const SONNET: Route = { provider: "claude-cli", model: "sonnet" };
const CLAUDE_NO_MODEL: Route = { provider: "claude-cli", model: "" };
const PAID_API: Route = { provider: "anthropic", model: "claude-opus-5-5" };
const OPENROUTER: Route = { provider: "openrouter", model: "google/gemma-4-31b-it:free" };

describe("isRouteAllowedForJob", () => {
  it("tuyến API trả phí không bao giờ được phép", () => {
    expect(isRouteAllowedForJob("writer", PAID_API)).toBe(false);
    expect(isRouteAllowedForJob("director", OPENROUTER)).toBe(false);
  });

  it("Opus chỉ ở việc allowOpus", () => {
    expect(isRouteAllowedForJob("director", OPUS)).toBe(true);
    expect(isRouteAllowedForJob("seo", OPUS)).toBe(false);
    expect(isRouteAllowedForJob("seo", SONNET)).toBe(true);
  });

  it("Claude không ghi model bị loại", () => {
    expect(isRouteAllowedForJob("director", CLAUDE_NO_MODEL)).toBe(false);
  });
});
