import { describe, expect, it } from "vitest";
import { renderStage } from "./render-progress";

describe("renderStage (VIEW-ENGINE AC-9, case 19)", () => {
  it("đọc bước đang chạy và số phút chưa nhích", () => {
    const progress = { steps: { tts: { state: "done", log: [] }, images: { state: "run", log: [{ at: "2026-12-07T13:00:00Z", text: "ảnh 22 xong" }] } } };
    expect(renderStage({ progress, updatedAt: new Date("2026-12-07T13:00:00Z"), now: new Date("2026-12-07T13:25:00Z") }))
      .toEqual({ step: "images", idleMinutes: 25 });
  });

  it("case 19: không có bước nào đang chạy thì trả null", () => {
    expect(renderStage({ progress: { steps: { tts: { state: "done" } } }, updatedAt: new Date(), now: new Date() })).toBe(null);
  });

  it("case 19: progress null/undefined thì trả null", () => {
    const updatedAt = new Date("2026-12-07T13:00:00Z");
    const now = new Date("2026-12-07T13:25:00Z");
    expect(renderStage({ progress: null, updatedAt, now })).toBe(null);
    expect(renderStage({ progress: undefined, updatedAt, now })).toBe(null);
  });

  it("case 19: progress sai dạng (chuỗi, thiếu steps, steps rỗng) thì trả null, không ném", () => {
    const updatedAt = new Date("2026-12-07T13:00:00Z");
    const now = new Date("2026-12-07T13:25:00Z");
    expect(renderStage({ progress: "hỏng", updatedAt, now })).toBe(null);
    expect(renderStage({ progress: {}, updatedAt, now })).toBe(null);
    expect(renderStage({ progress: { steps: {} }, updatedAt, now })).toBe(null);
    expect(renderStage({ progress: { steps: null }, updatedAt, now })).toBe(null);
  });

  it("chọn bước ĐẦU TIÊN có state run khi có nhiều bước", () => {
    const progress = { steps: { tts: { state: "done" }, images: { state: "run" }, render: { state: "run" } } };
    expect(renderStage({ progress, updatedAt: new Date("2026-12-07T13:00:00Z"), now: new Date("2026-12-07T13:10:00Z") })?.step).toBe("images");
  });

  it("vừa cập nhật thì chưa nhích 0 phút", () => {
    const at = new Date("2026-12-07T13:00:00Z");
    expect(renderStage({ progress: { steps: { tts: { state: "run" } } }, updatedAt: at, now: at })).toEqual({ step: "tts", idleMinutes: 0 });
  });

  it("case 26: nhịp tim ghi updatedAt mỗi phút nhưng log cuối của bước run cách 2 giờ → chưa nhích 120 phút", () => {
    const progress = { steps: { images: { state: "run", log: [{ at: "2026-12-07T11:00:00Z", text: "cũ" }, { at: "2026-12-07T11:05:00Z", text: "ảnh 22 xong" }] } } };
    const now = new Date("2026-12-07T13:05:00Z");
    expect(renderStage({ progress, updatedAt: now, now })).toEqual({ step: "images", idleMinutes: 120 });
  });

  it("case 26: bước run chưa có log thì lùi về updatedAt", () => {
    const progress = { steps: { images: { state: "run", log: [] } } };
    expect(renderStage({ progress, updatedAt: new Date("2026-12-07T13:00:00Z"), now: new Date("2026-12-07T13:07:00Z") }))
      .toEqual({ step: "images", idleMinutes: 7 });
  });

  it("case 26: log cuối có thời điểm hỏng thì lùi về updatedAt, không ra NaN", () => {
    const progress = { steps: { images: { state: "run", log: [{ at: "không phải ngày", text: "x" }] } } };
    expect(renderStage({ progress, updatedAt: new Date("2026-12-07T13:00:00Z"), now: new Date("2026-12-07T13:07:00Z") }))
      .toEqual({ step: "images", idleMinutes: 7 });
  });

  it("case 27: tick không chữ 1 phút trước, log cuối 3 giờ trước → chưa nhích 1 phút", () => {
    const progress = { steps: { images: { state: "run", tickAt: "2026-12-07T15:59:00Z", log: [{ at: "2026-12-07T13:00:00Z", text: "Bắt đầu" }] } } };
    expect(renderStage({ progress, updatedAt: new Date("2026-12-07T16:00:00Z"), now: new Date("2026-12-07T16:00:00Z") }))
      .toEqual({ step: "images", idleMinutes: 1 });
  });

  it("case 27: log cuối mới hơn tick thì lấy log", () => {
    const progress = { steps: { images: { state: "run", tickAt: "2026-12-07T13:00:00Z", log: [{ at: "2026-12-07T15:50:00Z", text: "x" }] } } };
    expect(renderStage({ progress, updatedAt: new Date("2026-12-07T16:00:00Z"), now: new Date("2026-12-07T16:00:00Z") })?.idleMinutes).toBe(10);
  });

  it("case 27: tickAt hỏng thì bỏ qua, progress cũ không có tickAt vẫn chạy", () => {
    const progress = { steps: { images: { state: "run", tickAt: "hỏng", log: [{ at: "2026-12-07T15:50:00Z", text: "x" }] } } };
    expect(renderStage({ progress, updatedAt: new Date("2026-12-07T16:00:00Z"), now: new Date("2026-12-07T16:00:00Z") })?.idleMinutes).toBe(10);
  });
});
