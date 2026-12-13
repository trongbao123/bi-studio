import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const textProviderGuard = vi.hoisted(() => vi.fn(() => { throw new Error("QC không được gọi AI văn bản/cloud"); }));
vi.mock("@/lib/ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ai")>()), textProvider: textProviderGuard }));

import type { QcWindow } from "@/lib/ai/gemini-video";
import { configuredBatchReviewer, configuredEngineDeps, type ReviewBatchFn } from "./qc-kaggle-review";

const ROOTS = ["src", "pipeline"];
const GEMINI_QC_FILE = path.join("src", "lib", "ai", "gemini-video.ts").replace(/\\/g, "/");
const FORBIDDEN_SYMBOLS = ["reviewVideoWindow", "defaultGeminiCli"];

function listProductionSources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "node_modules" ? [] : listProductionSources(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full.replace(/\\/g, "/")] : [];
  });
}

describe("video-qc chỉ chạy local (khoá hồi quy, AI-ROLE-ROUTING AC-5)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("không file production nào ngoài gemini-video.ts nhắc tới reviewVideoWindow/defaultGeminiCli", () => {
    const offenders = ROOTS.flatMap(listProductionSources)
      .filter((file) => file !== GEMINI_QC_FILE)
      .filter((file) => FORBIDDEN_SYMBOLS.some((symbol) => readFileSync(file, "utf8").includes(symbol)));
    expect(offenders).toEqual([]);
  });

  it("QC_ENGINE trống: không dựng đường chấm nào (QC AI tắt, không gọi mạng)", () => {
    vi.stubEnv("QC_ENGINE", "");
    expect(configuredEngineDeps(undefined)).toEqual({});
    const revision = readFileSync("pipeline/crew/revision.ts", "utf8");
    expect(revision).toMatch(/async function disabledReviewWindow\(\): Promise<never> \{\s*throw new Error\(QC_DISABLED_REASON\);/);
    expect(revision).toMatch(/reviewWindow: disabledReviewWindow/);
  });

  it("QC_ENGINE=kaggle lỗi: rơi CPU local, KHÔNG gọi provider văn bản", async () => {
    const windows: QcWindow[] = [{ from: 0, to: 10 }];
    const skipped: ReviewBatchFn = async (input) => ({ engine: "kaggle", reviewedWindows: input.windows, verdicts: input.windows.map(() => "skipped"), failures: [] });
    const cpu = vi.fn<ReviewBatchFn>(async (input) => ({ engine: "cpu", reviewedWindows: input.windows, verdicts: input.windows.map(() => "skipped"), failures: [] }));
    const review = configuredBatchReviewer({ engine: "kaggle", kaggle: skipped, cpu, frameStep: 1 });
    const result = await review({ windows, file: "x.mp4", context: "", cues: [] });
    expect(cpu).toHaveBeenCalledTimes(1);
    expect(result.engine).toBe("cpu");
    expect(textProviderGuard).not.toHaveBeenCalled();
  });
});
