import { describe, expect, it } from "vitest";
import type { Route } from "@/lib/ai/routing";
import { roleById } from "./roster";
import { routesForWindow } from "./window-routes";

describe("routesForWindow", () => {
  const defaults = roleById("film-editor").models;

  it("cửa sổ đầu giữ nguyên chuỗi (Opus)", () => {
    expect(routesForWindow(defaults, true)).toEqual(defaults);
  });

  it("cửa sổ thường hạ Opus của claude-cli xuống sonnet, giữ route dự phòng và thứ tự", () => {
    const out = routesForWindow(defaults, false);
    expect(out.map((r) => r.provider)).toEqual(defaults.map((r) => r.provider));
    expect(out[0]).toEqual({ provider: "claude-cli", model: "sonnet" });
    expect(out.slice(1)).toEqual(defaults.slice(1));
  });

  it("ghi đè DB chọn model khác (haiku, codex) được tôn trọng; Opus API hạ về Sonnet API", () => {
    const override: Route[] = [{ provider: "claude-cli", model: "haiku" }, { provider: "anthropic", model: "claude-opus-5-5" }, { provider: "codex-cli", model: "" }];
    expect(routesForWindow(override, false)).toEqual([{ provider: "claude-cli", model: "haiku" }, { provider: "anthropic", model: "claude-sonnet-5-5" }, { provider: "codex-cli", model: "" }]);
  });

  it("không đổi mảng gốc", () => {
    const copy = structuredClone(defaults);
    routesForWindow(defaults, false);
    expect(defaults).toEqual(copy);
  });
});
