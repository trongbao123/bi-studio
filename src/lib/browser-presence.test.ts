import { beforeEach, describe, expect, it, vi } from "vitest";
import { touchBrowserSeen } from "./browser-presence";

const writes = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@/db", () => ({ db: () => ({ insert: () => ({ values: () => ({ onConflictDoUpdate: writes }) }) }) }));

beforeEach(() => writes.mockClear());

describe("mốc Chrome hỏi việc", () => {
  it("ghi thưa: trong 60 giây chỉ ghi một lần", async () => {
    await touchBrowserSeen(new Date("2026-12-23T10:00:00Z"));
    await touchBrowserSeen(new Date("2026-12-23T10:00:30Z"));
    await touchBrowserSeen(new Date("2026-12-23T10:01:05Z"));

    expect(writes).toHaveBeenCalledTimes(2);
  });

  it("lỗi ghi không làm hỏng lượt giao việc", async () => {
    writes.mockRejectedValueOnce(new Error("mất kết nối"));

    await expect(touchBrowserSeen(new Date("2026-12-23T12:00:00Z"))).resolves.toBeUndefined();
  });
});
