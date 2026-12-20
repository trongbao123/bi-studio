import { describe, expect, it } from "vitest";
import { DEFAULT_IMAGE_MODEL, DEFAULT_MODEL, IMAGE_PROVIDERS, normalizeImageRouting, normalizeRouteList, PROVIDERS } from "./routing";

describe("PROVIDERS", () => {
  it("bộ chọn model của Codex có gpt-6.2-astra (mặc định của 7 việc)", () => {
    expect(PROVIDERS.find((p) => p.id === "codex-cli")?.models).toContain("gpt-6.2-astra");
  });
  it("openrouter giữ model free mặc định và biến môi trường", () => {
    expect(DEFAULT_MODEL.openrouter).toBe("google/gemma-4-31b-it:free");
    expect(PROVIDERS.find((p) => p.id === "openrouter")?.env).toBe("OPENROUTER_API_KEY");
  });
});

describe("normalizeRouteList", () => {
  it("cắt khoảng trắng thừa trong model", () => {
    expect(normalizeRouteList([{ provider: "gemini", model: " opus " }])).toEqual([{ provider: "gemini", model: "opus" }]);
  });
  it("nhận mọi provider đang có trong PROVIDERS, không hard-code riêng danh sách id", () => {
    for (const p of PROVIDERS) expect(normalizeRouteList([{ provider: p.id, model: "" }])).toEqual([{ provider: p.id, model: "" }]);
  });
  it("bỏ route có provider không hợp lệ, không phải object, hoặc vượt MAX_ROUTES", () => {
    expect(normalizeRouteList([{ provider: "khong-ton-tai", model: "" }, null, "x"])).toEqual([]);
    const many = Array.from({ length: 10 }, () => ({ provider: "gemini" as const, model: "" }));
    expect(normalizeRouteList(many)).toHaveLength(8);
  });
});

describe("AI vẽ ảnh web (AC-8)", () => {
  it("có lựa chọn Vẽ trên trình duyệt, không cần biến môi trường", () => {
    const web = IMAGE_PROVIDERS.find((p) => p.id === "web");
    expect(web?.label).toContain("Vẽ trên trình duyệt");
    expect(web?.env).toBe("");
    expect(DEFAULT_IMAGE_MODEL.web).toBe("chatgpt-web");
  });
  it("normalizeImageRouting giữ route web", () => {
    expect(normalizeImageRouting([{ provider: "web", model: "" }])).toEqual([{ provider: "web", model: "" }]);
  });
});
