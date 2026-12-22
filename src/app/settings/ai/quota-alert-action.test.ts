import { beforeEach, describe, expect, it, vi } from "vitest";

const { authorized, setPref, revalidatePath } = vi.hoisted(() => ({ authorized: vi.fn(), setPref: vi.fn(), revalidatePath: vi.fn() }));

vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: authorized }));
vi.mock("@/lib/quota-alert-store", () => ({ writeQuotaAlertPref: setPref }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { setQuotaAlertPrefAction } from "./quota-alert-action";

beforeEach(() => {
  vi.resetAllMocks();
  authorized.mockResolvedValue(true);
});

describe("AC-6 công tắc Hạn mức sắp cạn ở Cài đặt", () => {
  it("AC-6 cần đăng nhập trước khi ghi", async () => {
    authorized.mockResolvedValue(false);

    expect(await setQuotaAlertPrefAction(true)).toEqual({ error: "Cần đăng nhập." });
    expect(setPref).not.toHaveBeenCalled();
  });

  it.each([null, 0, "true", { enabled: true }])("AC-6 từ chối giá trị lạ %j", async (input) => {
    expect(await setQuotaAlertPrefAction(input)).toEqual({ error: "Giá trị thông báo không hợp lệ." });
    expect(setPref).not.toHaveBeenCalled();
  });

  it("AC-6 ghi đúng true/false rồi làm mới trang Cài đặt", async () => {
    await expect(setQuotaAlertPrefAction(true)).resolves.toHaveProperty("ok");
    await expect(setQuotaAlertPrefAction(false)).resolves.toHaveProperty("ok");

    expect(setPref.mock.calls).toEqual([[true], [false]]);
    expect(revalidatePath).toHaveBeenCalledWith("/settings/ai");
  });
});
