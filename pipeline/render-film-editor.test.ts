import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { textProvider } from "@/lib/ai";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { type EdlShot } from "@/lib/crew/edl";
import type { CrewJobCtx, CrewRecorder } from "./crew";

// `runLifeFilmEditor` (render.ts) gọi `textProvider().generateJson` qua `runFilmEditor` — kiểm soát được
// cả việc `textProvider()` tự ném (lỗi hạ tầng sớm nhất có thể) lẫn từng lượt `generateJson` (resolve/reject)
// per-test, không cần AI thật.
const generateJson = vi.fn();
vi.mock("@/lib/ai", () => ({ textProvider: vi.fn() }));

function windowShot(shotId: string): EdlShot {
  return { shotId, emotion: "calm", pace: "normal", camera: { move: "hold", zoomFrom: 1.0, zoomTo: 1.0 }, transitionIn: { type: "cut", seconds: 0.4 }, grade: "neutral", emphasis: [] };
}

function fragmentFor(ids: string[], from: number, to: number) {
  return { shots: ids.map(windowShot), music: [{ from, to, mood: "calm", gain: 0.3, swellAt: [], dropAt: [] }], sfx: [] };
}

/** Tay cầm `CrewRecorder` giả — ghi lại role/ctx đã `start`, `done`/`fail` là spy; không cần DB (cùng khuôn pipeline/history-render.test.ts). */
function fakeRecorder() {
  const started: { role: string; ctx: CrewJobCtx }[] = [];
  const failed: unknown[] = [];
  const recorder = {
    start: vi.fn(async (role: string, ctx: CrewJobCtx) => {
      started.push({ role, ctx });
      return {
        done: vi.fn(async () => {}),
        returned: vi.fn(async () => {}),
        fail: vi.fn(async (e: unknown) => {
          failed.push(e);
        }),
        skip: vi.fn(async () => {}),
      };
    }),
  } as unknown as CrewRecorder;
  return { recorder, started, failed };
}

describe("runLifeFilmEditor — cache theo nội dung EDL + không bao giờ làm hỏng render video dài chuyện đời", () => {
  const scenes = [{ start: 0, end: 20 }, { start: 20, end: 40 }];
  let dir: string;

  beforeEach(async () => {
    generateJson.mockReset();
    vi.mocked(textProvider).mockReset().mockImplementation(() => ({ lastModel: "fake-model", generateJson }) as never);
    dir = await mkdtemp(path.join(tmpdir(), "edl-cache-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("thiếu provider → ghi job lỗi và dừng dựng", async () => {
    vi.mocked(textProvider).mockImplementationOnce(() => {
      throw new Error("thiếu secret AI (mô phỏng lỗi hạ tầng)");
    });
    const { runLifeFilmEditor } = await import("./render");
    const { recorder, started, failed } = fakeRecorder();

    await expect(runLifeFilmEditor({ scenes, cues: [], seconds: 40, dir, tag: "-abc", recorder, ctx: {} })).rejects.toThrow("thiếu secret");
    expect(started.map((s) => s.role)).toEqual(["film-editor"]);
    expect(failed).toHaveLength(1);
  });

  it("AI hết quota toàn bộ (aiWindows=0) → KHÔNG lưu edl<tag>.json; chạy lại vẫn gọi AI thay vì dùng cache sai", async () => {
    generateJson.mockRejectedValue(new QuotaExhaustedError("hết lượt hôm nay"));
    const { runLifeFilmEditor } = await import("./render");
    const { recorder } = fakeRecorder();

    // Spec §7.1: AI hết lượt không chặn video — dùng dựng mặc định, KHÔNG lưu cache.
    await expect(runLifeFilmEditor({ scenes, cues: [], seconds: 40, dir, tag: "-abc", recorder, ctx: {} })).resolves.toMatchObject({ version: 1 });
    const written = await readFile(path.join(dir, "edl-abc.json"), "utf8").then(() => true, () => false);
    expect(written).toBe(false);

    generateJson.mockReset();
    generateJson.mockResolvedValueOnce(fragmentFor(["s0000", "s0001"], 0, 40));
    await runLifeFilmEditor({ scenes, cues: [], seconds: 40, dir, tag: "-abc", recorder, ctx: {} });
    expect(generateJson).toHaveBeenCalledTimes(1); // lần 2 vẫn phải gọi AI — không có cache (lần 1 không lưu)
  });

  it("AI thành công (tên file đúng edl<tag>.json) → chạy lại DÙNG LẠI cache, không gọi AI nữa", async () => {
    generateJson.mockResolvedValueOnce(fragmentFor(["s0000", "s0001"], 0, 40));
    const { runLifeFilmEditor } = await import("./render");
    const { recorder } = fakeRecorder();

    const first = await runLifeFilmEditor({ scenes, cues: [], seconds: 40, dir, tag: "-abc", recorder, ctx: {} });
    const written = await readFile(path.join(dir, "edl-abc.json"), "utf8").then(() => true, () => false);
    expect(written).toBe(true);

    generateJson.mockReset();
    const second = await runLifeFilmEditor({ scenes, cues: [], seconds: 40, dir, tag: "-abc", recorder, ctx: {} });
    expect(generateJson).not.toHaveBeenCalled();
    expect(second).toEqual(first);
  });

  it("bỏ cache đánh dấu hoàn tất nhưng thiếu quyết định cho một cảnh", async () => {
    generateJson.mockResolvedValue(fragmentFor(["s0000", "s0001"], 0, 40));
    const { runLifeFilmEditor } = await import("./render");
    const input = { scenes, cues: [], seconds: 40, dir, tag: "-abc", recorder: fakeRecorder().recorder, ctx: {} };
    await runLifeFilmEditor(input);
    const file = path.join(dir, "edl-abc.json");
    const cached = JSON.parse(await readFile(file, "utf8"));
    cached.edl.shots.pop();
    await writeFile(file, JSON.stringify(cached));
    await runLifeFilmEditor(input);
    expect(generateJson).toHaveBeenCalledTimes(2);
  });

  it("cache cùng tag nhưng mốc giây shot lệch > 0,05s (đạo diễn chia lại cảnh) → bỏ cache, gọi AI lại", async () => {
    generateJson.mockResolvedValueOnce(fragmentFor(["s0000", "s0001"], 0, 40));
    const { runLifeFilmEditor } = await import("./render");
    await runLifeFilmEditor({ scenes, cues: [], seconds: 40, dir, tag: "-abc", recorder: fakeRecorder().recorder, ctx: {} });

    generateJson.mockReset();
    generateJson.mockResolvedValueOnce(fragmentFor(["s0000", "s0001"], 0, 41));
    // Cùng tag (nội dung truyện không đổi) nhưng đạo diễn chia lại mốc giây (lệch 1s > 0,05s) — cache KHÔNG hợp lệ.
    const shiftedScenes = [{ start: 0, end: 21 }, { start: 21, end: 41 }];
    await runLifeFilmEditor({ scenes: shiftedScenes, cues: [], seconds: 41, dir, tag: "-abc", recorder: fakeRecorder().recorder, ctx: {} });
    expect(generateJson).toHaveBeenCalledTimes(1);
  });
});
