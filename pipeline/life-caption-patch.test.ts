import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { renderLifeCaptionPatch } from "./radio-compositor";
import { LIFE_LONG_CAPTION } from "./constants/life-caption.constant";
import { toAss } from "./text";

vi.mock("./ffmpeg", () => ({ ffmpeg: vi.fn(), filterPath: (value: string) => value }));

it("đốt đúng phụ đề karaoke của bản dài Chuyện đời trên ảnh sạch", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "life-caption-"));
  try {
    const cues = [{ start: 0, end: 2, text: "Một ngày mới" }];
    const out = path.join(dir, "section.mp4");
    await renderLifeCaptionPatch({ dir, original: "scene.mp4", start: 0, seconds: 2, cues, out });
    const ass = await readFile(out + ".ass", "utf8");
    expect(LIFE_LONG_CAPTION).toEqual({ fontSize: 62, marginV: 70 });
    expect(ass).toEqual(toAss(cues, { width: 1920, height: 1080, ...LIFE_LONG_CAPTION, karaoke: true }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
