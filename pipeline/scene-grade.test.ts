import { describe, expect, it } from "vitest";
import type { Edl, EdlShot } from "@/lib/crew/edl";
import type { Shot } from "@/lib/story/storyboard";
import { cameraFilter, cameraFilterContinuous, gradeFilter, styleOverrideFor, styleOverridesFor } from "./scene-grade";

const HOLD: EdlShot["camera"] = { move: "hold", zoomFrom: 1, zoomTo: 1.02 };
const PUSH: EdlShot["camera"] = { move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 };

describe("cameraFilter (nguồn TĨNH — ảnh lặp lại, vd tranh tư liệu)", () => {
  it("hold khớp đúng chuỗi zoompan cũ của renderer (z=1.02, giữa khung, d=frames)", () => {
    expect(cameraFilter(HOLD, 125, 1920, 1080)).toBe("zoompan=z=1.02:x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=125:s=1920x1080:fps=25");
  });

  it("push_in: d=frames (giữ một khung vào, lặp ra frames khung có zoom tăng dần)", () => {
    expect(cameraFilter(PUSH, 100, 1920, 1080)).toContain("d=100:");
  });
});

describe("cameraFilterContinuous (nguồn ĐỔI KHUNG mỗi giây hình — thẻ chữ, bản đồ)", () => {
  it("d=1 (không giữ khung vào, 1 khung vào ra đúng 1 khung ra) — tránh đứng hình/EPIPE", () => {
    const got = cameraFilterContinuous(PUSH, 100, 1920, 1080);
    expect(got).toContain("d=1:");
    expect(got).not.toContain("d=100:");
  });

  it("hold cũng giữ đúng z=1.02 ở chế độ liên tục, chỉ khác d", () => {
    expect(cameraFilterContinuous(HOLD, 50, 1920, 1080)).toBe("zoompan=z=1.02:x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s=1920x1080:fps=25");
  });

  it("pan_right lia máy sang phải, công thức x giống cameraFilter (chỉ d khác)", () => {
    const camera: EdlShot["camera"] = { move: "pan_right", zoomFrom: 1.12, zoomTo: 1.12 };
    expect(cameraFilterContinuous(camera, 80, 1920, 1080)).toContain("x='(iw-iw/zoom)*on/80'");
  });
});

describe("gradeFilter", () => {
  it("sepia_warm giữ đúng chuỗi SEPIA hiện tại của renderer", () => {
    expect(gradeFilter("sepia_warm")).toBe("colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131,eq=contrast=1.08:brightness=-0.03");
  });

  it("neutral trả chuỗi rỗng (không áp màu)", () => {
    expect(gradeFilter("neutral")).toBe("");
  });
});

const edlShot = (camera: EdlShot["camera"], grade: EdlShot["grade"]): EdlShot => ({
  shotId: "s0000",
  emotion: "calm",
  pace: "normal",
  camera,
  transitionIn: { type: "cut", seconds: 0.4 },
  grade,
  emphasis: [],
});

describe("styleOverrideFor — thẻ/bản đồ chỉ nhận camera/grade khi EDL THỰC SỰ khác defaultEdl", () => {
  it("cảnh tranh (art): LUÔN áp camera/grade của EDL, dù giống baseline (hành vi tranh không có khái niệm tắt)", () => {
    const shot = edlShot(HOLD, "sepia_warm");
    const style = styleOverrideFor(shot, shot, "art");
    expect(style).toEqual({ camera: HOLD, grade: "sepia_warm" });
  });

  it("cảnh thẻ/bản đồ: EDL giống hệt baseline (dựng mặc định, chưa có AI) → KHÔNG áp gì (undefined cả hai) — video ra giống trước Task 6", () => {
    const baseline = edlShot(HOLD, "sepia_warm");
    const edl = edlShot(HOLD, "sepia_warm");
    expect(styleOverrideFor(edl, baseline, "card")).toEqual({ camera: undefined, grade: undefined });
    expect(styleOverrideFor(edl, baseline, "map")).toEqual({ camera: undefined, grade: undefined });
  });

  it("cảnh thẻ/bản đồ: Film Editor ĐỔI máy quay khác baseline → áp máy quay mới, grade giữ undefined nếu không đổi", () => {
    const baseline = edlShot(HOLD, "sepia_warm");
    const edl = edlShot(PUSH, "sepia_warm");
    expect(styleOverrideFor(edl, baseline, "map")).toEqual({ camera: PUSH, grade: undefined });
  });

  it("cảnh thẻ/bản đồ: Film Editor ĐỔI tông màu khác baseline → áp tông màu mới, camera giữ undefined nếu không đổi", () => {
    const baseline = edlShot(HOLD, "sepia_warm");
    const edl = edlShot(HOLD, "night");
    expect(styleOverrideFor(edl, baseline, "card")).toEqual({ camera: undefined, grade: "night" });
  });
});

describe("styleOverridesFor — áp cho cả video, đúng thứ tự shots", () => {
  const shots: Shot[] = [
    { kind: "art", from: 0, to: 1, start: 0, end: 5, camera: "hold", sfx: [] },
    { kind: "card", from: 1, to: 2, start: 5, end: 10, camera: "hold", sfx: [] },
  ];

  it("dùng chính baseline làm edl (mô phỏng chưa chạy Film Editor) → art có style, card không", () => {
    const base: Edl = { version: 1, shots: [edlShot(HOLD, "sepia_warm"), edlShot(HOLD, "sepia_warm")], music: [], sfx: [], coldOpen: { shotIds: [], seconds: 0 }, notes: "" };
    const styles = styleOverridesFor(base, base, shots);
    expect(styles[0]).toEqual({ camera: HOLD, grade: "sepia_warm" });
    expect(styles[1]).toEqual({ camera: undefined, grade: undefined });
  });
});
