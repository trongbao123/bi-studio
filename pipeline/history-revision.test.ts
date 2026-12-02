import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultEdl, shotIdOf, type DirectorShot } from "@/lib/crew/edl";
import type { Shot } from "@/lib/story/storyboard";
import type { ArtImage } from "./scene-art";
import type { SceneRenderers } from "./history-scene";
import type { NarrationWithEngine } from "./history-render";

// `assembleHistoryFile`/`makeHistoryRerender` gọi ffmpeg thật qua nhiều lớp (`./ffmpeg`, `./history-transitions`,
// `./history-coldopen`, `./history-audio`) — giả các lớp đó bằng bản ĐỌC/GHÉP NỘI DUNG THẬT (không chỉ ghi "x"
// như `history-render.test.ts`), để truy được tới cùng nội dung cảnh nào thực sự lọt vào file cuối của MỖI
// vòng sửa (critical review round 1 #1: mỗi vòng phải ra file RIÊNG, không đè file vòng trước).
async function readIfExists(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch {
    return "";
  }
}

/** `ffmpeg` giả: đọc mọi `-i <path>` có tồn tại, nối nội dung lại, ghi vào đối số CUỐI (đường dẫn ra) — đủ để lần ngược nội dung cảnh nào đã vào file nào qua nhiều lớp ghép. */
async function fakeFfmpeg(args: string[]): Promise<void> {
  const inputs = args.flatMap((arg, i) => (arg === "-i" ? [args[i + 1]] : []));
  const contents = await Promise.all(inputs.map(readIfExists));
  const out = args.at(-1);
  if (typeof out === "string") await writeFile(out, contents.filter(Boolean).join("\n"));
}

vi.mock("./ffmpeg", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ffmpeg")>()),
  ffmpeg: vi.fn(fakeFfmpeg),
  duration: vi.fn(async () => 40),
  ffmpegLog: vi.fn(async () => ""),
}));
vi.mock("./history-coldopen", () => ({
  renderColdOpen: vi.fn(async ({ parts, out }: { parts: { file: string }[]; out: string }) => {
    const contents = await Promise.all(parts.map((p) => readIfExists(p.file)));
    await writeFile(out, contents.filter(Boolean).join("\n"));
  }),
}));
vi.mock("./history-transitions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./history-transitions")>()),
  joinWithTransitions: vi.fn(async (files: string[], _plan: unknown, out: string) => {
    const contents = await Promise.all(files.map(readIfExists));
    await writeFile(out, contents.filter(Boolean).join("\n"));
  }),
}));
vi.mock("./history-audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./history-audio")>()),
  historyAudioArgs: vi.fn(({ video, out }: { video: string; out: string }) => ["-i", video, out]),
}));
vi.mock("./text", () => ({ toAss: vi.fn(() => "fake-ass") }));

import { assembleHistoryFile, makeHistoryRedraw, makeHistoryRerender } from "./history-revision";

const art = (model: string): ArtImage => ({ file: "x", title: "Minh họa", url: "", license: "", artist: "", synthetic: true, model });

/**
 * Renderer giả GHI NỘI DUNG PHÂN BIỆT vào `out` (thay vì chỉ "x") — content của mỗi cảnh phải lần ra được tới
 * file cuối. `Shot` (đạo diễn) không có `.id` ổn định (chỉ `DirectorShot` có) nên tranh lại vẽ dùng CHÍNH
 * `artPrompt` (đã gắn ghi chú lỗi QC trong `makeHistoryRedraw`) làm dấu phân biệt giữa các vòng.
 */
function tracingRenderers(): SceneRenderers {
  return {
    terrain: async () => false,
    map: async ({ out }) => writeFile(out, "map"),
    card: async ({ out }) => writeFile(out, "card"),
    art: async ({ art: usedArt, out }) => writeFile(out, `art:${usedArt.model}`),
    findArt: async () => [],
    drawArt: async ({ shot }) => art(`redrawn:${shot.artPrompt}`),
  };
}

const shot = (o: Partial<Shot> & { kind: Shot["kind"] }): Shot => ({ from: 0, to: 1, start: 0, end: 5, camera: "hold", sfx: [], ...o });

describe("critical review round 1 #1 — mỗi vòng sửa dựng ra file RIÊNG, không đè nội dung vòng trước", () => {
  let dir: string;
  const narration: NarrationWithEngine = { audio: "voice.wav", cues: [], seconds: 10, engine: "test" };

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "history-revision-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("rerender 2 vòng liên tiếp cho CÙNG shot art → 2 file .r1/.r2 riêng, nội dung đúng vòng đó, file vòng trước KHÔNG bị ghi đè", async () => {
    const shots: Shot[] = [shot({ kind: "art", artQuery: "Tây Sơn", start: 0, end: 5 }), shot({ kind: "card", start: 5, end: 10 })];
    const directorShots: DirectorShot[] = shots.map((s, i) => ({ id: shotIdOf(i), start: s.start, end: s.end, kind: s.kind }));
    const edl = defaultEdl(directorShots, "lich-su");
    const baseline = edl;

    // Round 0 (đã dựng xong trước khi vào vòng sửa) — mô phỏng đúng state `renderAllScenes` để lại.
    const sceneDir0 = path.join(dir, "scene-000");
    await mkdir(sceneDir0, { recursive: true });
    const sceneFiles = [path.join(sceneDir0, "scene.mp4"), path.join(dir, "scene-001", "scene.mp4")];
    await mkdir(path.dirname(sceneFiles[1]), { recursive: true });
    await writeFile(sceneFiles[0], `art:${directorShots[0].id}:commons-round0`);
    await writeFile(sceneFiles[1], `card:${directorShots[1].id}`);
    const images: ArtImage[] = [];

    const renderers = tracingRenderers();
    const redrawnArt = new Map<string, ArtImage>();
    const redraw = makeHistoryRedraw({ dir, shots, directorShots, renderers, redrawnArt });
    const { rerender } = makeHistoryRerender({ dir, shots, directorShots, places: new Map(), renderers, sceneFiles, images, narration, baseline, redrawnArt });

    // Vòng 1: QC bắt lỗi visualMatch ở shot 0 → Image Artist vẽ lại → dựng lại CHỈ shot 0.
    await redraw(directorShots[0].id, "sai trang phục");
    const fileRound1 = await rerender([directorShots[0].id], edl);
    const contentRound1 = await readIfExists(fileRound1);

    // Vòng 2: QC vẫn chưa đạt, Image Artist vẽ lại LẦN NỮA cho CÙNG shot 0 (ghi chú khác, ảnh khác).
    redrawnArt.clear();
    await redraw(directorShots[0].id, "vẫn sai, vẽ lại lần 2");
    const fileRound2 = await rerender([directorShots[0].id], edl);
    const contentRound2 = await readIfExists(fileRound2);

    // Hai vòng PHẢI ra 2 đường dẫn khác nhau.
    expect(fileRound1).not.toBe(fileRound2);
    // Nội dung vòng 1 phải chứa đúng ảnh vẽ lại Ở VÒNG 1 (ghi chú lỗi của vòng 1), không lẫn ảnh gốc round0.
    expect(contentRound1).toContain("redrawn:");
    expect(contentRound1).toContain("sai trang phục");
    expect(contentRound1).not.toContain("commons-round0");
    expect(contentRound1).not.toContain("vẫn sai, vẽ lại lần 2");
    // Sau khi vòng 2 chạy xong, ĐỌC LẠI file vòng 1 trên đĩa — PHẢI VẪN còn đúng nội dung vòng 1 (không bị
    // vòng 2 ghi đè) — đây là lỗi critical #1 gốc: trước đây mọi vòng cùng ghi vào một path cố định.
    const fileRound1Again = await readIfExists(fileRound1);
    expect(fileRound1Again).toBe(contentRound1);
    // File vòng 2 phải khác nội dung vòng 1 (ảnh vẽ lại lần 2 khác lần 1) và không lẫn nội dung vòng 1.
    expect(contentRound2).not.toBe(contentRound1);
  });

  it("keeps the applied motion clip when QC changes grade and leaves hero_clip in the EDL", async () => {
    const artShot = shot({ kind: "art", artQuery: "Tây Sơn" });
    const shotId = shotIdOf(0);
    const directorShots = [{ id: shotId, start: 0, end: 5, kind: "art" as const }];
    const baseline = defaultEdl(directorShots, "lich-su");
    const edl = { ...baseline, shots: baseline.shots.map((style) => ({ ...style, emphasis: ["hero_clip" as const], grade: "night" as const })) };
    const sceneDir = path.join(dir, "scene-000");
    await mkdir(sceneDir);
    const sceneFile = path.join(sceneDir, "crew-scene.mp4");
    const motion = path.join(dir, "used-motion.mp4");
    await writeFile(sceneFile, "initial clip");
    await writeFile(motion, "original generated motion");
    const { rerender } = makeHistoryRerender({
      dir, shots: [artShot], directorShots, places: new Map(), renderers: tracingRenderers(), sceneFiles: [sceneFile],
      images: [], narration, baseline, redrawnArt: new Map(),
      sourceMedia: { art: new Map([[shotId, art("frozen-original")]]), motion: new Map([[shotId, motion]]) },
    });
    expect(await readIfExists(await rerender([shotId], edl))).toContain("original generated motion");
  });

  it("uses the frozen still when hero_clip is removed and honors a later explicit redraw", async () => {
    const artShot = shot({ kind: "art", artQuery: "Tây Sơn" });
    const shotId = shotIdOf(0);
    const directorShots = [{ id: shotId, start: 0, end: 5, kind: "art" as const }];
    const baseline = defaultEdl(directorShots, "lich-su");
    const animatedEdl = { ...baseline, shots: baseline.shots.map((style) => ({ ...style, emphasis: ["hero_clip" as const] })) };
    const sceneDir = path.join(dir, "scene-000");
    await mkdir(sceneDir);
    const sceneFile = path.join(sceneDir, "crew-scene.mp4");
    const motion = path.join(dir, "used-motion.mp4");
    await writeFile(sceneFile, "initial clip");
    await writeFile(motion, "original generated motion");
    const redrawnArt = new Map<string, ArtImage>();
    const { rerender } = makeHistoryRerender({
      dir, shots: [artShot], directorShots, places: new Map(), renderers: tracingRenderers(), sceneFiles: [sceneFile],
      images: [], narration, baseline, redrawnArt,
      sourceMedia: { art: new Map([[shotId, art("frozen-original")]]), motion: new Map([[shotId, motion]]) },
    });
    expect(await readIfExists(await rerender([shotId], baseline))).toContain("art:frozen-original");
    redrawnArt.set(shotId, art("explicit-replacement"));
    const rebuilt = await readIfExists(await rerender([shotId], animatedEdl));
    expect(rebuilt).toContain("art:explicit-replacement");
    expect(rebuilt).not.toContain("original generated motion");
  });

  it("assembleHistoryFile với tag khác nhau → file long<tag>.mp4 riêng, không đụng tag khác", async () => {
    const shots: Shot[] = [shot({ kind: "card", start: 0, end: 5 })];
    const directorShots: DirectorShot[] = shots.map((s, i) => ({ id: shotIdOf(i), start: s.start, end: s.end, kind: s.kind }));
    const edl = defaultEdl(directorShots, "lich-su");
    const sceneFile = path.join(dir, "scene.mp4");
    await writeFile(sceneFile, "card:s0000");

    const round0 = await assembleHistoryFile({ dir, shots, sceneFiles: [sceneFile], narration, edl, tag: "" });
    const round1 = await assembleHistoryFile({ dir, shots, sceneFiles: [sceneFile], narration, edl, tag: ".r1" });

    expect(round0.file).not.toBe(round1.file);
    expect(await readIfExists(round0.file)).toBe(await readIfExists(round1.file)); // cùng input scene → cùng nội dung, nhưng 2 file vật lý riêng
    const round0ContentBefore = await readIfExists(round0.file);
    // Đổi sceneFile rồi dựng lại tag .r1 lần 2 không được đụng tới round0.file đã dựng trước đó.
    await writeFile(sceneFile, "card:s0000-changed");
    await assembleHistoryFile({ dir, shots, sceneFiles: [sceneFile], narration, edl, tag: ".r1" });
    expect(await readIfExists(round0.file)).toBe(round0ContentBefore);
    expect(await readIfExists(round0.file)).not.toContain("changed");
  });
});

/** File còn tồn tại trên đĩa (không rỗng do bị xoá rồi ghi lại nhầm) — dùng `readFile` trực tiếp để phân biệt "không tồn tại" với "tồn tại nhưng nội dung rỗng". */
async function exists(file: string): Promise<boolean> {
  try {
    await readFile(file);
    return true;
  } catch {
    return false;
  }
}

describe("review round 2 (disk) — dọn file trung gian/vòng bị loại, runner GitHub ~14 GB", () => {
  let dir: string;
  const narration: NarrationWithEngine = { audio: "voice.wav", cues: [], seconds: 10, engine: "test" };

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "history-revision-disk-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("assembleHistoryFile xoá body/body-subs/mixed của ĐÚNG tag đó ngay sau khi dựng xong long<tag>.mp4, giữ long<tag>.mp4", async () => {
    const shots: Shot[] = [shot({ kind: "card", start: 0, end: 5 })];
    const directorShots: DirectorShot[] = shots.map((s, i) => ({ id: shotIdOf(i), start: s.start, end: s.end, kind: s.kind }));
    const edl = defaultEdl(directorShots, "lich-su");
    const sceneFile = path.join(dir, "scene.mp4");
    await writeFile(sceneFile, "card:s0000");

    const result = await assembleHistoryFile({ dir, shots, sceneFiles: [sceneFile], narration, edl, tag: ".r1" });

    expect(await exists(result.file)).toBe(true);
    expect(await exists(path.join(dir, "body.r1.mp4"))).toBe(false);
    expect(await exists(path.join(dir, "body-subs.r1.mp4"))).toBe(false);
    expect(await exists(path.join(dir, "mixed.r1.mp4"))).toBe(false);
  });

  it("makeHistoryRerender xoá file cảnh CŨ của shot ngay khi shot đó được vá LẦN NỮA (không chờ discardRound)", async () => {
    const shots: Shot[] = [shot({ kind: "art", artQuery: "Tây Sơn", start: 0, end: 5 })];
    const directorShots: DirectorShot[] = shots.map((s, i) => ({ id: shotIdOf(i), start: s.start, end: s.end, kind: s.kind }));
    const edl = defaultEdl(directorShots, "lich-su");
    const sceneFile = path.join(dir, "scene-000", "scene.mp4");
    await mkdir(path.dirname(sceneFile), { recursive: true });
    await writeFile(sceneFile, "art:commons-round0");
    const images: ArtImage[] = [];
    const renderers = tracingRenderers();
    const redrawnArt = new Map<string, ArtImage>();
    const { rerender } = makeHistoryRerender({ dir, shots, directorShots, places: new Map(), renderers, sceneFiles: [sceneFile], images, narration, baseline: edl, redrawnArt });

    await rerender([directorShots[0].id], edl);
    const sceneRound1 = path.join(dir, "scene-000", "scene.r1.mp4");
    expect(await exists(sceneRound1)).toBe(true);
    expect(await exists(sceneFile)).toBe(false); // file cảnh gốc (vòng 0) đã bị xoá — vòng 1 không cần nó nữa

    await rerender([directorShots[0].id], edl);
    expect(await exists(sceneRound1)).toBe(false); // vòng 2 vá lại CÙNG shot → file cảnh vòng 1 giờ bị xoá
    expect(await exists(path.join(dir, "scene-000", "scene.r2.mp4"))).toBe(true);
  });

  it("discardRound xoá đúng long<tag>.mp4 của vòng bị loại", async () => {
    const shots: Shot[] = [shot({ kind: "card", start: 0, end: 5 })];
    const directorShots: DirectorShot[] = shots.map((s, i) => ({ id: shotIdOf(i), start: s.start, end: s.end, kind: s.kind }));
    const edl = defaultEdl(directorShots, "lich-su");
    const sceneFile = path.join(dir, "scene.mp4");
    await writeFile(sceneFile, "card:s0000");
    const images: ArtImage[] = [];
    const renderers = tracingRenderers();
    const { rerender, discardRound } = makeHistoryRerender({ dir, shots, directorShots, places: new Map(), renderers, sceneFiles: [sceneFile], images, narration, baseline: edl, redrawnArt: new Map() });

    const fileRound1 = await rerender([], edl);
    expect(await exists(fileRound1)).toBe(true);

    await discardRound(fileRound1);

    expect(await exists(fileRound1)).toBe(false);
  });
});
