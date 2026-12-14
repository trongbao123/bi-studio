import { EventEmitter } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { CPU_BUDGET_REASON, CPU_FAILURE_REASON, cpuReviewSettings, reviewWindowsOnCpu } from "./qc-cpu";

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn }));

const windows = [{ from: 100, to: 200 }, { from: 300, to: 400 }];
const input = { file: "movie.mp4", windows, context: "review", cues: [{ start: 90, end: 110, text: "hello" }] };

describe("CPU worker checkpoint", () => {
  it("hết hạn khi cửa sổ sau chưa xong: phục hồi cửa sổ đã ghi và giữ giây theo bản xuất", async () => {
    let manifest;
    spawn.mockImplementationOnce((_command, args: string[]) => {
      const worker = new EventEmitter();
      const jobs = args.at(-2)!;
      const checkpoint = args.at(-1)!;
      void (async () => {
        manifest = JSON.parse(await readFile(jobs, "utf8"));
        await writeFile(checkpoint, JSON.stringify({ engine: "cpu", windows: [{
          id: "w0", scores: { pacing: 92 }, issues: [{
            at: 2, until: 5, severity: "minor", criterion: "pacing", note: "slow", suggestion: "trim",
          }],
        }] }));
        worker.emit("close", 124);
      })().catch(error => worker.emit("error", error));
      return worker;
    });
    const settings = cpuReviewSettings({});
    const out = await reviewWindowsOnCpu(input, settings);
    expect(manifest).toMatchObject({ frameStep: 30, prompts: { "qc.chunk": expect.stringContaining("[qc.chunk]") }, windows: [
      { ...windows[0], file: path.resolve(input.file), cues: [{ start: 0, end: 10, text: "hello" }] },
      { ...windows[1], file: path.resolve(input.file), cues: [] },
    ] });
    expect(out.verdicts).toMatchObject([{ issues: [{ at: 102, until: 105 }] }, "skipped"]);
    expect(out.failures).toEqual([{ ...windows[1], reason: CPU_BUDGET_REASON }]);
    expect(settings.remainingMs).toBeLessThan(45 * 60_000);
  });

  it.each([[124, CPU_BUDGET_REASON], [137, CPU_FAILURE_REASON], [1, CPU_FAILURE_REASON]])("chưa có checkpoint lúc thoát %i", async (code, reason) => {
    spawn.mockImplementationOnce(() => {
      const worker = new EventEmitter();
      queueMicrotask(() => worker.emit("close", code));
      return worker;
    });
    const out = await reviewWindowsOnCpu(input, cpuReviewSettings({}));
    expect(out.verdicts).toEqual(["skipped", "skipped"]);
    expect(out.failures.map(failure => failure.reason)).toEqual([reason, reason]);
  });

  it("không mở worker khi vòng trước đã dùng hết ngân sách", async () => {
    spawn.mockClear();
    const out = await reviewWindowsOnCpu(input, { remainingMs: 0, frameStep: 30 });
    expect(out.failures.map(failure => failure.reason)).toEqual([CPU_BUDGET_REASON, CPU_BUDGET_REASON]);
    expect(spawn).not.toHaveBeenCalled();
  });
});
