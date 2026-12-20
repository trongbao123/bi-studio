import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { castChunkFile, dropStaleTts, markTts, ttsChunkFile, ttsChunks } from "./tts-cache";

async function setup() {
  const dir = await mkdtemp(path.join(tmpdir(), "tts-cache-"));
  const wav = path.join(dir, "tts-A-000.wav");
  const fast = path.join(dir, "tts-A-000-x1.2.wav");
  await writeFile(wav, "old");
  await writeFile(fast, "old");
  return { wav, fast };
}

describe("cache giọng đọc theo văn bản", () => {
  it("văn bản đoạn đổi thì xoá file giọng cũ (cả bản tăng tốc) để đọc lại", async () => {
    const { wav, fast } = await setup();
    await markTts(wav, "Thần Ma Táng Cổ. Chương 1. Câu đầu.");
    await dropStaleTts(wav, [fast], "Câu đầu.");
    expect(existsSync(wav)).toBe(false);
    expect(existsSync(fast)).toBe(false);
  });
  it("văn bản giữ nguyên thì giữ cache", async () => {
    const { wav, fast } = await setup();
    await markTts(wav, "Câu đầu.");
    await dropStaleTts(wav, [fast], "Câu đầu.");
    expect(await readFile(wav, "utf8")).toBe("old");
    expect(existsSync(fast)).toBe(true);
  });
  it("file cũ chưa có dấu văn bản (cache trước bản sửa) thì vẫn dùng — không đốt lại lượt giọng", async () => {
    const { wav, fast } = await setup();
    await dropStaleTts(wav, [fast], "gì cũng được");
    expect(existsSync(wav)).toBe(true);
  });
});

describe("ttsChunks", () => {
  it("số có dấu chấm kiểu Việt không bị tách giữa chữ số (review vòng 3 LIFE-VOICE-CLEAN: sentences() dùng chung)", () => {
    const chunks = ttsChunks("Ông vay 3.500.000 đồng. Lúc 9.30 sáng ông về.");
    expect(chunks.flat().join(" ")).toBe("Ông vay 3.500.000 đồng. Lúc 9.30 sáng ông về.");
  });
});

describe("VOICE-NORTH AC-6 [YC-4] file giọng cũ của người kể khác không bị dùng lại", () => {
  it("đổi giọng Kim Thanh sang Đức Trí cho tên file cache khác nhau (cả đọc liền lẫn phân vai)", () => {
    const dir = "render";
    expect(ttsChunkFile(dir, "vieneu-Kim Thanh", 0)).not.toBe(ttsChunkFile(dir, "vieneu-Đức Trí", 0));
    const turn = (voice: string) => [{ speaker: "narrator", voice, style: "", text: "Bà Lài ngồi bên hiên." }];
    expect(castChunkFile(dir, turn("vieneu-Kim Thanh"), 0)).not.toBe(castChunkFile(dir, turn("vieneu-Đức Trí"), 0));
  });
});
