import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL, defaultRouting, noChargeRoutes, normalizeRouteList, normalizeRouting, PROVIDERS, promote } from "./routing";

describe("defaultRouting", () => {
  it("gói Pro/Plus (CLI) đứng trước API: truyện Claude, meta ChatGPT, việc nhẹ Gemini CLI", () => {
    const d = defaultRouting();
    expect(d.story[0]).toEqual({ provider: "claude-cli", model: "haiku" });
    expect(d.story[1]).toEqual({ provider: "claude-cli", model: "sonnet" });
    expect(d.meta[0]).toEqual({ provider: "codex-cli", model: "gpt-6-luna" });
    expect(d.summary[0].provider).toBe("gemini-cli");
    expect(d.scenes[0].provider).toBe("gemini-cli");
    for (const routes of Object.values(d)) expect(routes.some((route) => route.provider === "gemini")).toBe(false);
  });
  it("truyện: OpenRouter (Gemma free) chèn ngay sau 2 route claude-cli, model rỗng = mặc định", () => {
    const { story } = defaultRouting();
    expect(story.slice(0, 3).map((x) => x.provider)).toEqual(["claude-cli", "claude-cli", "openrouter"]);
    expect(DEFAULT_MODEL.openrouter).toBe("google/gemma-4-31b-it:free");
    expect(PROVIDERS.find((p) => p.id === "openrouter")?.env).toBe("OPENROUTER_API_KEY");
  });
  it("normalizeRouting giữ route openrouter đã lưu", () => {
    const saved = { story: [{ provider: "openrouter", model: "" }] };
    expect(normalizeRouting(saved).story).toEqual([{ provider: "openrouter", model: "" }]);
  });
  it("chưa lưu gì thì dùng mặc định", () => expect(normalizeRouting(null)).toEqual(defaultRouting()));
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

describe("promote", () => {
  it("đưa AI lên đầu, bỏ trùng, giữ AI khác làm dự phòng", () => {
    const out = promote(defaultRouting(), "meta", { provider: "gemini-cli", model: "" });
    expect(out.meta[0]).toEqual({ provider: "gemini-cli", model: "" });
    expect(out.meta.filter((x) => x.provider === "gemini-cli")).toHaveLength(1);
    expect(out.meta).toHaveLength(defaultRouting().meta.length);
    expect(out.story).toEqual(defaultRouting().story);
  });
});

it("giữ thứ tự tuyến gói sẵn có và model miễn phí, chặn fallback khi chỉ có API tính phí", () => {
  const routes = [
    { provider: "anthropic", model: "" }, { provider: "openrouter", model: "vendor/paid" },
    { provider: "openrouter", model: "vendor/model:free" }, { provider: "codex-cli", model: "" },
  ] as const;
  expect(noChargeRoutes(routes)).toEqual(routes.slice(2));
  expect(() => noChargeRoutes(routes.slice(0, 2))).toThrow();
});
