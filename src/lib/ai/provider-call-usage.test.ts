import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ recordJobUsage: vi.fn() }));
vi.mock("./job-usage", async (original) => ({ ...(await original<typeof import("./job-usage")>()), recordJobUsage: mocks.recordJobUsage }));

import { QuotaExhaustedError } from "./gemini";
import { recordProviderCall } from "./provider-call-usage";

const COLORIST = { job: "colorist", provider: "gemini-cli", model: "gemini-4-carbon-medium" } as const;

beforeEach(() => vi.clearAllMocks());

describe("recordProviderCall (việc gọi provider trực tiếp, không qua router)", () => {
  it("lượt thành công ghi một dòng thống kê theo job + tuyến và trả kết quả", async () => {
    const result = await recordProviderCall(COLORIST, async () => "xong");
    expect(result).toBe("xong");
    expect(mocks.recordJobUsage).toHaveBeenCalledTimes(1);
    expect(mocks.recordJobUsage.mock.calls[0][0]).toMatchObject({ job: "colorist", provider: "gemini-cli", model: "gemini-4-carbon-medium", calls: 1, failures: 0, quotaHits: 0 });
  });

  it("lượt lỗi ghi failures=1 và ném lại đúng lỗi gốc", async () => {
    const boom = new Error("CLI chết");
    await expect(recordProviderCall(COLORIST, async () => { throw boom; })).rejects.toBe(boom);
    expect(mocks.recordJobUsage.mock.calls[0][0]).toMatchObject({ calls: 1, failures: 1, quotaHits: 0 });
  });

  it("hết quota ghi quotaHits=1, không tính là lỗi", async () => {
    await expect(recordProviderCall(COLORIST, async () => { throw new QuotaExhaustedError("hết"); })).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect(mocks.recordJobUsage.mock.calls[0][0]).toMatchObject({ failures: 0, quotaHits: 1 });
  });
});
