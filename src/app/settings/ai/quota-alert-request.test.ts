import { beforeEach, describe, expect, it, vi } from "vitest";

const { action } = vi.hoisted(() => ({ action: vi.fn() }));
vi.mock("./quota-alert-action", () => ({ setQuotaAlertPrefAction: action }));

import { requestQuotaAlertChange } from "./quota-alert-request";

beforeEach(() => vi.resetAllMocks());

describe("AC-6 đổi công tắc có xử lý lỗi", () => {
  it("lưu được thì giữ trạng thái mới kèm lời báo", async () => {
    action.mockResolvedValue({ ok: "Đã bật." });

    expect(await requestQuotaAlertChange(true)).toEqual({ applied: true, message: "Đã bật." });
  });

  it("máy chủ trả lỗi thì hoàn trạng thái và báo lỗi", async () => {
    action.mockResolvedValue({ error: "Cần đăng nhập." });

    expect(await requestQuotaAlertChange(true)).toEqual({ applied: false, message: "Cần đăng nhập." });
  });

  it("action ném lỗi mạng thì hoàn trạng thái và báo, không reject", async () => {
    action.mockRejectedValue(new Error("network"));

    const result = await requestQuotaAlertChange(true);

    expect(result.applied).toBe(false);
    expect(result.message).toContain("Không lưu được");
  });
});
