import { constants, setPriority } from "node:os";
import { expect, it, vi } from "vitest";
import { ffmpegAbortable } from "./ffmpeg";

vi.mock("node:os", async original => ({ ...(await original<typeof import("node:os")>()), setPriority: vi.fn(() => { throw new Error("EPERM"); }) }));

it("AC-20 [YC-1] ưu tiên dưới bình thường; đặt không được vẫn chạy tiếp", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const short = ["-f", "lavfi", "-i", "color=black:s=64x64", "-t", "1", "-f", "null", "-"];

  await expect(ffmpegAbortable({ args: short, signal: new AbortController().signal, lowPriority: true })).resolves.toBeUndefined();

  expect(setPriority).toHaveBeenCalledWith(expect.any(Number), constants.priority.PRIORITY_BELOW_NORMAL);
  expect(warn).toHaveBeenCalled();
  warn.mockRestore();
}, 20_000);
