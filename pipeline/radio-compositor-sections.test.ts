import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ffmpeg, ffmpegAbortable } from "./ffmpeg";
import { renderRadioVideo } from "./radio-compositor";
import { SectionPreviews } from "./section-preview";

vi.mock("./ffmpeg", async original => ({ ...(await original<typeof import("./ffmpeg")>()), ffmpeg: vi.fn(), ffmpegAbortable: vi.fn() }));
vi.mock("@/db", () => ({ db: vi.fn() }));
vi.mock("./release", () => ({ uploadAssetWithSignal: vi.fn(), removeReleaseAssets: vi.fn(), listReleaseAssets: vi.fn() }));

const encode = vi.mocked(ffmpeg);
let dir: string;

/** Ghi file giả ở đối số cuối như ffmpeg thật. */
async function fakeEncode(args: string[]) {
  await writeFile(args[args.length - 1], "mp4");
}

function program() {
  return {
    dir, out: path.join(dir, "radio.mp4"), portrait: "host.png", fallbackImage: "scene.jpg", channel: "Kênh",
    backgrounds: [{ seconds: 2 }, { seconds: 3 }], narration: { audio: "voice.wav", seconds: 5, cues: [] },
  };
}

/** Hook ghi lại thứ tự gọi và kiểm file đoạn còn trên đĩa lúc đợi hàng đợi. */
function recorder() {
  const events: string[] = [];
  const files: string[] = [];
  const hooks = {
    onStart: ({ index, total, start, seconds }: { index: number; total: number; start: number; seconds: number }) => { events.push(`start ${index}/${total} ${start}+${seconds}`); },
    onDone: ({ index, file }: { index: number; file: string }) => { events.push(`done ${index}`); files.push(file); },
    onError: ({ index }: { index: number }) => { events.push(`error ${index}`); },
    settle: vi.fn(async () => {
      for (const file of files) await access(file);
      events.push("settle");
    }),
  };

  return { events, files, hooks };
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "radio-sections-"));
  encode.mockReset();
  encode.mockImplementation(fakeEncode);
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

it("AC-2 [YC-1] báo từng đoạn theo thứ tự và đợi hàng đợi trước khi xoá file đoạn", async () => {
  const { events, files, hooks } = recorder();

  await renderRadioVideo({ ...program(), hooks });

  expect(events).toEqual(["start 0/2 0+2", "done 0", "start 1/2 2+3", "done 1", "settle"]);
  expect(files.map(file => path.basename(file))).toEqual(["section-0.mp4", "section-1.mp4"]);
  await expect(access(files[0])).rejects.toThrow();
});

it("AC-2 [YC-1] không truyền hook thì số lệnh ffmpeg và file ra như cũ", async () => {
  await renderRadioVideo(program());

  expect(encode).toHaveBeenCalledTimes(4);
  await access(path.join(dir, "radio.mp4"));
});

it("AC-3 [YC-1] đoạn lỗi thì báo lỗi đúng đoạn, vẫn đợi hàng đợi và ném lỗi gốc", async () => {
  encode.mockImplementation(async args => {
    if (args[args.length - 1].endsWith("section-1.mp4")) throw new Error("hết bộ nhớ");
    await fakeEncode(args);
  });
  const { events, hooks } = recorder();

  await expect(renderRadioVideo({ ...program(), hooks })).rejects.toThrow("hết bộ nhớ");

  expect(events).toEqual(["start 0/2 0+2", "done 0", "start 1/2 2+3", "error 1", "settle"]);
});

it("AC-18 [YC-1] clip treo không bao giờ xong thì lượt dựng vẫn ra video", async () => {
  vi.mocked(ffmpegAbortable).mockImplementation(() => new Promise<never>(() => {}));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const hooks = new SectionPreviews({
    videoId: 7, releaseId: 5, soundtrack: "voice.wav", dir, track: { set: vi.fn(), log: vi.fn() },
    limits: { minClipMs: 20, maxClipMs: 20, settleMs: 100, maxConsecutiveFailures: 3 },
  });

  await renderRadioVideo({ ...program(), hooks });

  await access(path.join(dir, "radio.mp4"));
  warn.mockRestore();
});
