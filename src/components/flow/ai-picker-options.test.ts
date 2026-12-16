import { describe, expect, it } from "vitest";
import { isMeteredProvider } from "@/lib/ai/routing";
import { pickerRoutes, valueAfterSave } from "./ai-picker-options";

describe("pickerRoutes (ô chọn AI trên màn flow)", () => {
  it("không liệt kê tuyến API trả phí ở việc nào", () => {
    for (const job of ["writer", "seo", "scene-prompts"] as const) {
      expect(pickerRoutes(job).filter((route) => isMeteredProvider(route.provider))).toEqual([]);
    }
  });

  it("cho chọn Opus ở Writer và ẩn Opus ở SEO, scene-prompts", () => {
    expect(pickerRoutes("writer")).toContainEqual({ provider: "claude-cli", model: "opus" });
    for (const job of ["seo", "scene-prompts"] as const) {
      expect(pickerRoutes(job).some((route) => /opus/i.test(route.model))).toBe(false);
    }
  });

  it("vẫn có Sonnet và Codex để chọn", () => {
    const routes = pickerRoutes("seo");
    expect(routes).toContainEqual({ provider: "claude-cli", model: "sonnet" });
    expect(routes).toContainEqual({ provider: "codex-cli", model: "gpt-6.2-astra" });
  });
});

describe("valueAfterSave", () => {
  it("server từ chối thì về giá trị cũ", () => {
    expect(valueAfterSave({ previous: "a|x", requested: "b|y", result: { error: "Opus chỉ dành cho việc quan trọng" } })).toBe("a|x");
  });

  it("server nhận thì giữ giá trị vừa chọn", () => {
    expect(valueAfterSave({ previous: "a|x", requested: "b|y", result: { ok: "Đã lưu." } })).toBe("b|y");
  });
});
