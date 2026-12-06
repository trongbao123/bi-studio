import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { ArtImage } from "./scene-art";
import { readArtCache, writeArtCache } from "./history-art-sidecar";

const image = (o: Partial<ArtImage> & { file: string }): ArtImage => ({ title: "File:A.jpg", url: "u", license: "Public domain", artist: "X", synthetic: false, ...o });

describe("readArtCache/writeArtCache — sidecar tranh theo khoá qua các LƯỢT dựng (review vòng 1 C3)", () => {
  it("chưa có sidecar nào (lượt đầu) → null", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "art-sidecar-"));
    expect(await readArtCache(dir)).toBeNull();
  });

  it("ghi rồi đọc lại đúng ảnh đã cất, kể cả danh sách rỗng (Commons tra xong thật không có)", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "art-sidecar-"));
    const file = path.join(dir, "art-ai.jpg");
    await writeFile(file, "x");
    await writeArtCache(dir, [image({ file })]);
    expect(await readArtCache(dir)).toEqual([image({ file })]);

    const emptyDir = await mkdtemp(path.join(os.tmpdir(), "art-sidecar-empty-"));
    await writeArtCache(emptyDir, []);
    expect(await readArtCache(emptyDir)).toEqual([]);
  });

  it("sidecar trỏ tới file ảnh ĐÃ BỊ XOÁ → coi như chưa có (null), không ghi công ảnh không còn tồn tại", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "art-sidecar-missing-"));
    await writeArtCache(dir, [image({ file: path.join(dir, "khong-ton-tai.jpg") })]);
    expect(await readArtCache(dir)).toBeNull();
  });

  it("sidecar JSON hỏng (không parse được) → null, không ném lỗi giết lượt dựng", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "art-sidecar-broken-"));
    await writeFile(path.join(dir, "art.json"), "{không phải json");
    expect(await readArtCache(dir)).toBeNull();
  });

  it("sidecar thiếu field hợp lệ (vd images không phải mảng ArtImage) → null", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "art-sidecar-shape-"));
    await writeFile(path.join(dir, "art.json"), JSON.stringify({ images: [{ file: "a.jpg" }] }));
    expect(await readArtCache(dir)).toBeNull();
  });
});
