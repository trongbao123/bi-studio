import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fluxSize, preferRoute } from "./images";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";

/** Dòng `image_routing` giả mà `@/db` trả về. */
const dbState = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: async () => dbState.rows }) }) }) }));
vi.mock("./codex-draw-accounts", async (original) => ({ ...(await original<typeof import("./codex-draw-accounts")>()), hasCodexAccount: () => true }));
vi.mock("@/lib/ai/cli", async (original) => ({ ...(await original<typeof import("@/lib/ai/cli")>()), cliReady: () => true }));

describe("fluxSize", () => {
  it("giữ đúng khung video dài / Short (bội số 64)", () => {
    expect(fluxSize({ width: 1280, height: 768, seed: 1 })).toBe("1280x768");
    expect(fluxSize({ width: 768, height: 1408, seed: 1 })).toBe("768x1408");
  });
  it("ảnh quá lớn thì thu về ~1,3 MP cho đỡ tiền", () => {
    const [w, h] = fluxSize({ width: 2048, height: 2048, seed: 1 }).split("x").map(Number);
    expect(w * h).toBeLessThanOrEqual(1280 * 1024 * 1.05);
    expect(w % 64).toBe(0);
    expect(h % 64).toBe(0);
  });
});

describe("ảnh bị chặn kiểm duyệt", () => {
  it("nhận ra lỗi moderation của OpenAI, không nhầm với hết lượt", async () => {
    const { isModerationBlock } = await import("./images");
    expect(isModerationBlock(new Error('codex (gói) lỗi: ... safety_violations=[self-harm, violence]. "code": "moderation_blocked"'))).toBe(true);
    expect(isModerationBlock(new Error("rate limit reached"))).toBe(false);
  });
  it("nhận ra lượt Codex không được cấp công cụ vẽ (lỗi chập chờn, vẽ lại được)", async () => {
    const { isCodexToolMissing } = await import("./images");
    expect(isCodexToolMissing(new Error("codex (gói) lỗi: graded, no text codex I can’t generate the image in this turn because the image generation tool isn’t available in my active tools. tokens use"))).toBe(true);
    expect(isCodexToolMissing(new Error("Grok hết lượt vẽ"))).toBe(false);
  });
  it("prompt dịu: bỏ từ máu me, giữ bố cục, thêm ràng buộc an toàn", async () => {
    const { softenPrompt } = await import("./images");
    const p = softenPrompt("Lin Yuan stabbing the giant toad, blood spraying, corpses of hunters around, glowing green poison mist, low angle");
    expect(p).not.toMatch(/blood spraying|corpses|stabbing/i);
    expect(p).toContain("giant toad");
    expect(p).toContain("glowing green poison mist");
    expect(p).toContain(PipelinePromptKey.ImageSoftenPrompt);
  });
});

describe("preferRoute", () => {
  const list = [
    { provider: "codex" as const, model: "" },
    { provider: "grok" as const, model: "" },
    { provider: "gemini" as const, model: "" },
  ];
  it("đưa AI ưu tiên lên đầu, giữ thứ tự còn lại", () =>
    expect(preferRoute(list, "grok").map((r) => r.provider)).toEqual(["grok", "codex", "gemini"]));
  it("không có trong danh sách hoặc không ưu tiên → giữ nguyên", () => {
    expect(preferRoute(list, "openai")).toBe(list);
    expect(preferRoute(list, undefined)).toBe(list);
  });
});

describe("cầu dao AI vẽ hết lượt", () => {
  it("preferRoute giữ nguyên thứ tự khi AI ưu tiên không có trong danh sách", () => {
    const list = [{ provider: "grok" as const, model: "" }, { provider: "codex" as const, model: "" }];
    expect(preferRoute(list, "codex").map((r) => r.provider)).toEqual(["codex", "grok"]);
  });
});

describe("AI vẽ trên trình duyệt (AC-8)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", "postgres://test");
    vi.stubEnv("GROK_AUTH_JSON", "");
    vi.stubEnv("IMAGE_ALLOW_FLUX", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("route web được giữ không cần key", async () => {
    dbState.rows = [{ value: [{ provider: "web" }] }];
    const { imageRouting } = await import("./images");
    expect((await imageRouting()).map((r) => r.provider)).toEqual(["web"]);
  });
  it("có sẵn Codex mà chưa xếp thì KHÔNG tự chèn lên đầu", async () => {
    dbState.rows = [{ value: [{ provider: "web" }] }];
    const { imageRouting } = await import("./images");
    expect((await imageRouting()).some((r) => r.provider === "codex")).toBe(false);
  });
  it("danh sách rỗng sau lọc → lỗi rõ kiểm Cài đặt AI, KHÔNG lùi về web", async () => {
    dbState.rows = [];
    const { imageRouting } = await import("./images");
    await expect(imageRouting()).rejects.toThrow(/Không AI vẽ nào sẵn sàng/);
  });
  it("preferRoute chèn grok lên đầu khi có key dù grok không nằm trong danh sách", async () => {
    vi.stubEnv("GROK_AUTH_JSON", "{}");
    const { preferRoute } = await import("./images");
    const list = [{ provider: "web" as const, model: "" }];
    expect(preferRoute(list, "grok").map((r) => r.provider)).toEqual(["grok", "web"]);
  });
  it("preferRoute không chèn grok khi không có key", async () => {
    const { preferRoute } = await import("./images");
    const list = [{ provider: "web" as const, model: "" }];
    expect(preferRoute(list, "grok")).toBe(list);
  });
});

describe("drawImage route web → chờ extension vẽ (AC-1)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", "postgres://test");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("trong ngữ cảnh renderVideo: ảnh chưa có → ném WebArtistPendingError 1 mục, không thử AI sau", async () => {
    dbState.rows = [{ value: [{ provider: "web" }, { provider: "grok" }] }];
    vi.stubEnv("GROK_AUTH_JSON", "{}");
    const { drawImage } = await import("./images");
    const { gatherWebImages } = await import("./web-artist-context");
    const { WebArtistPendingError } = await import("@/lib/web-artist/web-artist");
    const outFile = path.join(mkdtempSync(path.join(tmpdir(), "web-art-")), "long-img-0.jpg");
    const error = await gatherWebImages(() => drawImage("a prompt", outFile, { width: 1280, height: 768, seed: 1 })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WebArtistPendingError);
    expect((error as InstanceType<typeof WebArtistPendingError>).requests).toEqual([{ file: outFile, prompt: "a prompt", width: 1280, height: 768 }]);
  });
});

describe("drawImage ngoài renderVideo (đổi ảnh theo ghi chú, vẽ lại chân dung radio) không bao giờ ném sentinel chờ vẽ", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", "postgres://test");
    vi.stubEnv("GROK_AUTH_JSON", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("routesForImmediateDraw: bỏ web, giữ thứ tự các AI còn lại", async () => {
    const { routesForImmediateDraw } = await import("./web-artist-context");
    const list = [{ provider: "web" as const, model: "" }, { provider: "grok" as const, model: "" }, { provider: "gemini" as const, model: "" }];
    expect(routesForImmediateDraw(list).map((route) => route.provider)).toEqual(["grok", "gemini"]);
  });

  it("chỉ còn web → không có AI vẽ ngay, không lùi về Codex dù máy có Codex", async () => {
    const { routesForImmediateDraw } = await import("./web-artist-context");
    expect(routesForImmediateDraw([{ provider: "web" as const, model: "" }])).toEqual([]);
  });

  it("chỉ còn web và không AI nào khác → lỗi thường nói rõ cần AI vẽ khác, không phải sentinel", async () => {
    dbState.rows = [{ value: [{ provider: "web" }] }];
    vi.doMock("./codex-draw-accounts", async (original) => ({ ...(await original<typeof import("./codex-draw-accounts")>()), hasCodexAccount: () => true }));
    const { drawImage } = await import("./images");
    const { WebArtistPendingError } = await import("@/lib/web-artist/web-artist");
    const outFile = path.join(mkdtempSync(path.join(tmpdir(), "web-art-")), "swap.jpg");
    const error = await drawImage("a prompt", outFile, { width: 1280, height: 768, seed: 1 }).catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(WebArtistPendingError);
    expect((error as Error).message).toMatch(/AI vẽ khác/);
    vi.doUnmock("./codex-draw-accounts");
  });
});

describe("một nguồn sự thật cho web là nguồn chính (WEB-ARTIST finding 1)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", "postgres://test");
    vi.stubEnv("GROK_AUTH_JSON", "");
    vi.stubEnv("IMAGE_ALLOW_FLUX", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock("./codex-draw-accounts");
    vi.doUnmock("@/lib/ai/grok-auth");
  });

  /** Gọi drawImage trong ngữ cảnh gom ảnh và trả lỗi nhận được. */
  async function gatherDraw(): Promise<unknown> {
    const { drawImage } = await import("./images");
    const { gatherWebImages } = await import("./web-artist-context");
    const outFile = path.join(mkdtempSync(path.join(tmpdir(), "web-art-")), "long-img-0.jpg");

    return gatherWebImages(() => drawImage("a prompt", outFile, { width: 1280, height: 768, seed: 1 })).catch((e: unknown) => e);
  }

  it("[codex] chưa sẵn sàng trong ngữ cảnh gom: lỗi thường, không sentinel chờ vẽ", async () => {
    dbState.rows = [{ value: [{ provider: "codex" }] }];
    vi.doMock("./codex-draw-accounts", async (original) => ({ ...(await original<typeof import("./codex-draw-accounts")>()), hasCodexAccount: () => false }));
    const { WebArtistPendingError } = await import("@/lib/web-artist/web-artist");
    const error = await gatherDraw();
    expect(error).not.toBeInstanceOf(WebArtistPendingError);
    expect((error as Error).message).toMatch(/Không AI vẽ nào sẵn sàng/);
  });

  it("[grok, web] grok hết lượt trong ngữ cảnh gom: hết lượt thường, không sentinel chờ vẽ", async () => {
    dbState.rows = [{ value: [{ provider: "grok" }, { provider: "web" }] }];
    vi.stubEnv("GROK_AUTH_JSON", "{}");
    const { QuotaExhaustedError } = await import("@/lib/ai");
    vi.doMock("@/lib/ai/grok-auth", async (original) => ({
      ...(await original<typeof import("@/lib/ai/grok-auth")>()),
      withGrokAuth: async () => {
        throw new QuotaExhaustedError("grok hết lượt");
      },
    }));
    const { WebArtistPendingError } = await import("@/lib/web-artist/web-artist");
    const error = await gatherDraw();
    expect(error).not.toBeInstanceOf(WebArtistPendingError);
    expect(error).toBeInstanceOf(QuotaExhaustedError);
  });

  it("[web] một mình trong ngữ cảnh gom: vẫn gom ảnh như cũ", async () => {
    dbState.rows = [{ value: [{ provider: "web" }] }];
    const { WebArtistPendingError } = await import("@/lib/web-artist/web-artist");
    const error = await gatherDraw();
    expect(error).toBeInstanceOf(WebArtistPendingError);
  });
});
