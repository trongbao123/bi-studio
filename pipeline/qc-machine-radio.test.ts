import { describe, expect, it } from "vitest";
import { machineQc } from "./qc-machine";

const SECONDS = 600;
const CLEAN_AUDIO = "Integrated loudness:\n I: -16.0 LUFS\nTrue peak:\n Peak: -2.0 dBFS";

async function run({ radio, background }: { radio: boolean; background: string }) {
  const commands: string[][] = [];
  const runFfmpegLog = (args: string[]) => {
    commands.push(args);

    return Promise.resolve(args.join(" ").includes("crop=") ? background : CLEAN_AUDIO);
  };
  const scanVideo = () => Promise.resolve({ log: "", frames: Buffer.alloc(0) });
  const result = await machineQc({ file: "long.mp4", expectedSeconds: SECONDS, radio }, { measureDuration: () => Promise.resolve(SECONDS), runFfmpegLog, scanVideo });

  return { result, commands };
}

describe("QC máy vùng nền radio", () => {
  it("AC-1 nền đứng hình lâu là lỗi kỹ thuật nặng dù sóng âm và phụ đề vẫn chạy", async () => {
    const { result } = await run({ radio: true, background: "freeze_start: 100\nfreeze_duration: 90\nfreeze_end: 190" });
    expect(result.pass).toBe(false);
    expect(result.problems.map((problem) => problem.issue)).toEqual([expect.objectContaining({ at: 100, until: 190, criterion: "technical", severity: "major" })]);
  });

  it("AC-1 nền đen dưới chân dung và phụ đề cũng bị bắt", async () => {
    const { result } = await run({ radio: true, background: "black_start:300 black_end:360 black_duration:60" });
    expect(result.problems.map((problem) => problem.kind)).toEqual(["black"]);
  });

  it("AC-1 nền lặp clip ngắn đang chuyển động không thành lỗi", async () => {
    const { result, commands } = await run({ radio: true, background: "" });
    expect(result.pass).toBe(true);
    expect(commands.some((args) => args.join(" ").includes("freezedetect"))).toBe(true);
  });

  it("AC-3 video không phải radio không đo thêm vùng nền", async () => {
    const { commands } = await run({ radio: false, background: "freeze_start: 100\nfreeze_duration: 90" });
    expect(commands.some((args) => args.join(" ").includes("crop="))).toBe(false);
  });
});
