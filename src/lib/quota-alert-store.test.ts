import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: () => { throw new Error("db down"); } }));

import { readQuotaAlertPrefOrOff } from "./quota-alert-store";

afterEach(() => vi.restoreAllMocks());

describe("AC-6 đọc công tắc khi DB lỗi", () => {
  it("coi như tắt nhưng ghi log, không nuốt im lặng", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    expect(await readQuotaAlertPrefOrOff()).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
  });
});
