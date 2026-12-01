import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ensureSprite, keyColorOf, pngHasAlpha, SPRITE_STYLE, spriteDataUri, spritePrompt } from "./sprites";

describe("prompt vẽ lính giấy", () => {
  it("có kiểu vẽ chung, có phe và thời kỳ, không có chi tiết hiện đại", () => {
    const prompt = spritePrompt({ kind: "infantry", side: "quân Tây Sơn", era: "Việt Nam cuối thế kỷ 18" });
    expect(prompt).toContain(SPRITE_STYLE);
    expect(prompt).toContain("quân Tây Sơn");
    expect(prompt).toContain("Việt Nam cuối thế kỷ 18");
    for (const modern of ["tactical", "modern", "rifle", "camouflage"]) expect(prompt.toLowerCase()).not.toContain(modern);
  });

  it("mỗi loại quân có mô tả riêng", () => {
    const base = { side: "quân Thanh", era: "thế kỷ 18" };
    expect(spritePrompt({ ...base, kind: "cavalry" })).not.toBe(spritePrompt({ ...base, kind: "infantry" }));
    expect(spritePrompt({ ...base, kind: "elephant" })).toMatch(/elephant/i);
  });
});

describe("vẽ lính giấy (có cache)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("vẽ một lần rồi dùng lại, không gọi AI lần hai", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "sprite-"));
    const draw = vi.fn(async (_prompt: string, file: string) => void (await writeFile(file, Buffer.alloc(20_000))));
    const { ensureSprite } = await import("./sprites");
    const spec = { kind: "infantry" as const, side: "Tây Sơn", era: "1789", dir, draw, cutout: async () => {} };
    const first = await ensureSprite(spec);
    const second = await ensureSprite(spec);
    expect(second).toBe(first);
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("ảnh vẽ hỏng (quá nhỏ) → ném lỗi, không lưu làm cache", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "sprite-"));
    const draw = vi.fn(async (_prompt: string, file: string) => void (await writeFile(file, Buffer.alloc(10))));
    const { ensureSprite } = await import("./sprites");
    await expect(ensureSprite({ kind: "cavalry", side: "Thanh", era: "1789", dir, draw, cutout: async () => {} })).rejects.toThrow(/hỏng|nhỏ/i);
  });
});

describe("nhúng ảnh vào SVG", () => {
  it("đổi PNG thành data URI", async () => {
    const file = path.join(await mkdtemp(path.join(tmpdir(), "sprite-")), "a.png");
    await writeFile(file, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    expect(await spriteDataUri(file)).toBe("data:image/png;base64,iVBORw==");
  });
});

describe("sprite giữ alpha (video #10094: nền đen vuông quanh lính)", () => {
  it("màu khoá là điểm ảnh góc, dạng 0xRRGGBB", () => {
    expect(keyColorOf(Buffer.from([0, 0, 0]))).toBe("0x000000");
    expect(keyColorOf(Buffer.from([255, 250, 16]))).toBe("0xfffa10");
  });

  it("nhận biết PNG có kênh alpha qua header (RGBA/xám+alpha), RGB thì không", () => {
    const png = (colorType: number) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(17), Buffer.from([colorType])]);
    expect(pngHasAlpha(png(6))).toBe(true);
    expect(pngHasAlpha(png(4))).toBe(true);
    expect(pngHasAlpha(png(2))).toBe(false);
    expect(pngHasAlpha(Buffer.from("not a png at all, just text bytes here"))).toBe(false);
  });

  it("tách nền hỏng → ném lỗi và XOÁ ảnh, không để ảnh nền đục nằm trong cache", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "sprite-"));
    const draw = async (_p: string, file: string) => void (await writeFile(file, Buffer.alloc(20_000)));
    const cutout = async () => {
      throw new Error("không tách được");
    };
    const spec = { kind: "infantry" as const, side: "Tây Sơn", era: "1789", dir, draw, cutout };
    await expect(ensureSprite(spec)).rejects.toThrow(/không tách/);
    // lần sau phải vẽ lại chứ không dùng nhầm ảnh đục
    const again = vi.fn(draw);
    await expect(ensureSprite({ ...spec, draw: again, cutout: async () => {} })).resolves.toContain("sprite-infantry");
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("prompt đòi nền trắng phẳng để tách được, không đòi 'transparent' (AI trả nền đen)", () => {
    expect(SPRITE_STYLE).toMatch(/white background/);
    expect(SPRITE_STYLE).not.toMatch(/transparent/);
  });
});
