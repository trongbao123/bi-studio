import { describe, expect, it } from "vitest";
import { orphanKernelSlugs } from "./kaggle";

const HOUR = 3_600_000;
const now = Date.parse("2026-12-06T12:00:00Z");
const at = (hoursAgo: number) => new Date(now - hoursAgo * HOUR).toISOString();

describe("orphanKernelSlugs", () => {
  it("dọn kernel của mình còn chiếm slot quá 7 giờ", () => {
    const kernels = [{ ref: "u/mts-tts-run-a", lastRunTime: at(15) }];
    expect(orphanKernelSlugs(kernels, new Set(["mts-tts-run-a"]), now)).toEqual(["mts-tts-run-a"]);
  });

  it("giữ kernel mới chạy và kernel đã xong", () => {
    const kernels = [
      { ref: "u/mts-tts-run-new", lastRunTime: at(1) },
      { ref: "u/mts-render-run-done", lastRunTime: at(20) },
    ];
    expect(orphanKernelSlugs(kernels, new Set(["mts-tts-run-new"]), now)).toEqual([]);
  });

  it("không đụng kernel ngoài pipeline hoặc thiếu mốc thời gian", () => {
    const kernels = [
      { ref: "u/qwen8b-evidence-eval", lastRunTime: at(99) },
      { ref: "u/mts-tts-run-b" },
    ];
    expect(orphanKernelSlugs(kernels, new Set(["qwen8b-evidence-eval", "mts-tts-run-b"]), now)).toEqual([]);
  });
});
