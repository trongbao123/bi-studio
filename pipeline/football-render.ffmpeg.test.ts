import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { match, scriptInput } from "../tests/fixtures/football-scene";
import type { FootballSpeak } from "./football-render-voice";

const FULL_FFMPEG = "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg";
if (existsSync(FULL_FFMPEG)) {
  process.env.FFMPEG = FULL_FFMPEG;
}
const { ffmpeg } = await import("./ffmpeg");
const { renderFootballVideo } = await import("./football-render");

const SECONDS = 6;

const tone: FootballSpeak = async ({ text, dir }) => {
  const audio = path.join(dir, "tone.wav");
  await ffmpeg(["-f", "lavfi", "-i", `sine=f=220:r=24000:d=${SECONDS}`, "-af", "volume=2", audio]);

  return { audio, seconds: SECONDS, cues: [{ start: 0, end: SECONDS, text: text.slice(0, 48) }] };
};

const input = scriptInput({
  results: [match({ home: "Arsenal", away: "Chelsea", homeScore: 2, awayScore: 1 })],
  segments: [...scriptInput().segments, { kind: "ket-qua", storyIds: [], text: "Arsenal thắng Chelsea." }],
});

const workdir = () => mkdtemp(path.join(os.tmpdir(), "bong-da-"));

function childProcesses(dir: string): string {
  try {
    return execFileSync("/usr/bin/pgrep", ["-f", dir]).toString().trim();
  } catch (error) {
    const { status } = error as { status?: number };
    if (status === 1) {
      return "";
    }
    throw error;
  }
}

async function finishedScenes(dir: string): Promise<string[]> {
  const files = await readdir(path.join(dir, "scenes")).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  });

  return files.filter((file) => file.endsWith(".mp4") && !file.includes(".part"));
}

describe("AC-8 AC-9 renderFootballVideo", () => {
  it("abort giữa chừng dừng cả ffmpeg con; chạy lại dùng lại cảnh đã xong, chỉ một video dài", async () => {
    const dir = await workdir();
    const controller = new AbortController();
    const watcher = setInterval(async () => {
      const done = await finishedScenes(dir);
      if (done.length > 0) {
        controller.abort(new Error("mất chỗ"));
      }
    }, 100);

    await expect(renderFootballVideo({ input, dir, speak: tone, signal: controller.signal })).rejects.toThrow("mất chỗ");
    clearInterval(watcher);
    expect(childProcesses(dir)).toBe("");

    const [scene] = await finishedScenes(dir);
    const before = await stat(path.join(dir, "scenes", scene));
    const video = await renderFootballVideo({ input, dir, speak: tone });
    const after = await stat(path.join(dir, "scenes", scene));
    const outputs = (await readdir(dir)).filter((file) => file.endsWith(".mp4"));

    expect(after.mtimeMs).toBe(before.mtimeMs);
    expect(video.seconds).toBeCloseTo(4 * SECONDS, 0);
    expect(video.credits).toContain("Kevin MacLeod");
    expect(outputs).toEqual(["picture.mp4", "video.mp4"]);
    expect((await stat(video.thumbnail)).size).toBeGreaterThan(10_000);
  }, 240_000);

  it("đã abort từ trước thì không gọi giọng đọc", async () => {
    const speak = vi.fn(tone);
    const signal = AbortSignal.abort(new Error("huỷ"));

    await expect(renderFootballVideo({ input, dir: await workdir(), speak, signal })).rejects.toThrow("huỷ");
    expect(speak).not.toHaveBeenCalled();
  });

  it("giọng câm thì QC trượt, không trả video", async () => {
    const mute: FootballSpeak = async ({ dir }) => {
      const audio = path.join(dir, "mute.wav");
      await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", String(SECONDS), audio]);

      return { audio, seconds: SECONDS, cues: [] };
    };

    await expect(renderFootballVideo({ input, dir: await workdir(), speak: mute, music: false })).rejects.toThrow("chưa đạt");
  }, 240_000);
});
