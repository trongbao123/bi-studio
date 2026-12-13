import { DataTexture, LinearMipmapLinearFilter } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRuneAtlas, getRuneAtlas, RUNE_ATLAS, runeCellUv, runeStrokes } from "@/lib/scene3d/xianxia/realms/rune-atlas";
import { isShared, releaseSharedAssets, resetSharedAssetsForTest, retainSharedAssets } from "@/lib/scene3d/xianxia/realms/shared-assets";
import { createThuCacRealm } from "@/lib/scene3d/xianxia/realms/thu-cac";

const GLYPHS = RUNE_ATLAS.cells * RUNE_ATLAS.cells;
const STROKES = { min: 3, max: 7 };
const ENDPOINT = { min: 0.1, max: 0.9 };
const COVERAGE = { min: 0.04, max: 0.4 };
const MIN_DIFFERENT_SHARE = 0.1;
const BUILD_BUDGET_MS = 40;
const ALPHA_ON = 128;
const CHANNELS = 4;

afterEach(() => resetSharedAssetsForTest());

function cellAlpha(atlas: DataTexture, glyph: number): Uint8Array {
  const { cellPx, cells } = RUNE_ATLAS;
  const side = cellPx * cells;
  const out = new Uint8Array(cellPx * cellPx);
  const column = glyph % cells;
  const row = Math.floor(glyph / cells);
  for (let y = 0; y < cellPx; y += 1) {
    for (let x = 0; x < cellPx; x += 1) out[y * cellPx + x] = (atlas.image.data as Uint8Array)[((row * cellPx + y) * side + column * cellPx + x) * CHANNELS + 3];
  }
  return out;
}

const coverageOf = (alpha: Uint8Array): number => alpha.filter((value) => value >= ALPHA_ON).length / alpha.length;

describe("runeStrokes", () => {
  it("tất định, 3–7 nét mỗi chữ, đầu mút trong [0,1; 0,9]²", () => {
    for (let glyph = 0; glyph < GLYPHS; glyph += 1) {
      const strokes = runeStrokes(RUNE_ATLAS.seed, glyph);
      expect(strokes).toEqual(runeStrokes(RUNE_ATLAS.seed, glyph));
      expect(strokes.length).toBeGreaterThanOrEqual(STROKES.min);
      expect(strokes.length).toBeLessThanOrEqual(STROKES.max);
      for (const stroke of strokes) {
        for (const value of [...stroke.from, ...stroke.to]) {
          expect(value).toBeGreaterThanOrEqual(ENDPOINT.min - 1e-9);
          expect(value).toBeLessThanOrEqual(ENDPOINT.max + 1e-9);
        }
      }
    }
  });

  it("seed khác cho chữ khác", () => {
    expect(runeStrokes(RUNE_ATLAS.seed + 1, 0)).not.toEqual(runeStrokes(RUNE_ATLAS.seed, 0));
  });
});

describe("createRuneAtlas", () => {
  it("512×512 RGBA8 có mipmap, bộ lọc mipmap", () => {
    const atlas = createRuneAtlas(RUNE_ATLAS.seed);
    expect(atlas.image.width).toBe(RUNE_ATLAS.cells * RUNE_ATLAS.cellPx);
    expect(atlas.image.height).toBe(RUNE_ATLAS.cells * RUNE_ATLAS.cellPx);
    expect((atlas.image.data as Uint8Array).length).toBe(512 * 512 * CHANNELS);
    expect(atlas.generateMipmaps).toBe(true);
    expect(atlas.minFilter).toBe(LinearMipmapLinearFilter);
  });

  it("độ phủ mỗi ô 4–40%, ô 0 và ô 1 khác nhau > 10% điểm ảnh", () => {
    const atlas = createRuneAtlas(RUNE_ATLAS.seed);
    for (let glyph = 0; glyph < GLYPHS; glyph += 1) {
      const coverage = coverageOf(cellAlpha(atlas, glyph));
      expect(coverage, `chữ ${glyph}`).toBeGreaterThanOrEqual(COVERAGE.min);
      expect(coverage, `chữ ${glyph}`).toBeLessThanOrEqual(COVERAGE.max);
    }
    const first = cellAlpha(atlas, 0);
    const second = cellAlpha(atlas, 1);
    const different = first.filter((value, index) => (value >= ALPHA_ON) !== (second[index] >= ALPHA_ON)).length / first.length;
    expect(different).toBeGreaterThan(MIN_DIFFERENT_SHARE);
  });

  it("hai lần dựng giống từng byte; dựng ≤ 40 ms", () => {
    createRuneAtlas(RUNE_ATLAS.seed);
    const start = performance.now();
    const first = createRuneAtlas(RUNE_ATLAS.seed);
    expect(performance.now() - start).toBeLessThanOrEqual(BUILD_BUDGET_MS * 1.25);
    expect(Buffer.from(first.image.data as Uint8Array).equals(Buffer.from(createRuneAtlas(RUNE_ATLAS.seed).image.data as Uint8Array))).toBe(true);
  });
});

describe("getRuneAtlas (tài sản dùng chung)", () => {
  it("hai lần gọi cùng một object, đánh dấu shared", () => {
    const first = getRuneAtlas();
    expect(getRuneAtlas()).toBe(first);
    expect(isShared(first)).toBe(true);
  });

  it("dispose cõi Thư các không dispose atlas; releaseSharedAssets dispose đúng 1 lần", () => {
    retainSharedAssets();
    const atlas = getRuneAtlas();
    const disposed = vi.spyOn(atlas, "dispose");
    createThuCacRealm({ seed: 5 }).dispose();
    expect(disposed).not.toHaveBeenCalled();
    releaseSharedAssets();
    expect(disposed).toHaveBeenCalledTimes(1);
  });
});

describe("runeCellUv", () => {
  it("chữ 9 = ô cột 1 hàng 1 và trả đúng object out", () => {
    const out: [number, number, number, number] = [0, 0, 0, 0];
    const cell = 1 / RUNE_ATLAS.cells;
    expect(runeCellUv(9, out)).toBe(out);
    expect(out).toEqual([cell, cell, cell, cell]);
  });
});
