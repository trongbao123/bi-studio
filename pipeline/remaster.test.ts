import { describe, expect, it } from "vitest";
import { EXPORT_PEAK_LIMIT, exportPeakGuard } from "./audio-limits";
import { remasterArgs } from "./remaster";

describe("chuỗi chặn đỉnh tiếng xuất release", () => {
  it("hạ 48 kHz TRƯỚC limiter (không resample sau), limiter -2 dBFS, mờ vào cuối chuỗi", () => {
    const chain = exportPeakGuard();
    const at = (needle: string) => chain.indexOf(needle);
    expect(at("aresample=48000")).toBeGreaterThanOrEqual(0);
    expect(at("aresample=48000")).toBeLessThan(at("alimiter="));
    expect(at("alimiter=")).toBeLessThan(at("afade=t=in"));
    expect(chain).toContain(`alimiter=limit=${EXPORT_PEAK_LIMIT}:level=false`);
    expect(EXPORT_PEAK_LIMIT).toBeLessThanOrEqual(0.79);
  });

  it("remaster giữ nguyên hình (-c:v copy), không loudnorm lại, không cắt độ dài", () => {
    const args = remasterArgs("in.mp4", "out.mp4");
    expect(args).toEqual(expect.arrayContaining(["-c:v", "copy", "-af", exportPeakGuard()]));
    expect(args.join(" ")).not.toContain("loudnorm");
    expect(args).not.toContain("-shortest");
    expect(args.at(-1)).toBe("out.mp4");
  });
});
