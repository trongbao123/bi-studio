import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * faster-whisper 1.2.1 gọi `av.open(..., metadata_errors=...)`; PyAV 19 bỏ tham số này nên
 * whisper chết và QC AI không chấm được video nào (12/12/2026: mọi video rơi về "chờ duyệt").
 */
const AV_PIN = /["']av(==1[0-8](\.\d+)*|<19)["']/;

const readRepoFile = (relativePath: string) => readFileSync(join(__dirname, "..", relativePath), "utf8");

describe("phụ thuộc Python của QC AI", () => {
  it("QC trên CPU runner ghim PyAV dưới 19", () => {
    expect(readRepoFile("scripts/qc-cpu.sh")).toMatch(AV_PIN);
  });

  it("máy nghe lại giọng trinh thám ghim PyAV dưới 19", () => {
    expect(readRepoFile("ve2d/cai-nghe.sh")).toMatch(AV_PIN);
  });

  it("QC trên Kaggle ghim PyAV dưới 19", () => {
    expect(readRepoFile("kaggle/qcvlm/run.py")).toMatch(AV_PIN);
  });
});
