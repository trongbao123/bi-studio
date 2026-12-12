import { describe, expect, it } from "vitest";
import { pushStatusView, summarizeHealth } from "./settings-status";

describe("summarizeHealth", () => {
  it("tất cả chạy được → ok, đếm theo tổng", () => {
    expect(summarizeHealth(["ok", "ok"])).toEqual({ tone: "ok", label: "2/2 chạy được" });
  });
  it("có lỗi → bad, kể cả khi còn cái chạy được", () => {
    expect(summarizeHealth(["ok", "bad", "warn"])).toEqual({ tone: "bad", label: "1/3 chạy được" });
  });
  it("chỉ hết lượt/chưa thử (không lỗi) → warn", () => {
    expect(summarizeHealth(["ok", "warn", "idle"])).toEqual({ tone: "warn", label: "1/3 chạy được" });
  });
  it("rỗng → idle", () => {
    expect(summarizeHealth([])).toEqual({ tone: "idle", label: "Chưa có" });
  });
});

describe("pushStatusView", () => {
  it("thiếu khoá VAPID → cảnh báo thiếu", () => {
    expect(pushStatusView({ hasPublicKey: false, support: "ready", status: "off" })).toEqual({ tone: "bad", label: "Thiếu khoá" });
  });
  it("iPhone chưa thêm vào màn hình chính → warn", () => {
    expect(pushStatusView({ hasPublicKey: true, support: "ios-install", status: "off" }).tone).toBe("warn");
  });
  it("đã đăng ký trên máy → ok Đang bật", () => {
    expect(pushStatusView({ hasPublicKey: true, support: "ready", status: "on" })).toEqual({ tone: "ok", label: "Đang bật" });
  });
  it("chưa đăng ký → idle Chưa bật", () => {
    expect(pushStatusView({ hasPublicKey: true, support: "ready", status: "off" })).toEqual({ tone: "idle", label: "Chưa bật" });
  });
  it("chưa biết trạng thái (SSR) → idle Đang kiểm tra", () => {
    expect(pushStatusView({ hasPublicKey: true, support: null, status: "loading" })).toEqual({ tone: "idle", label: "Đang kiểm tra" });
  });
});
