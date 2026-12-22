import { afterEach, describe, expect, it, vi } from "vitest";

const { sendPush } = vi.hoisted(() => ({ sendPush: vi.fn() }));
vi.mock("@/lib/push/send", () => ({ sendWebPush: sendPush }));

import { notifyDelivered } from "./notify";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("AC-7 notifyDelivered", () => {
  it("push tới ít nhất một máy thì tính là đã gửi dù Telegram thiếu cấu hình", async () => {
    sendPush.mockResolvedValue({ configured: true, sent: 1, removed: 0, failed: 0 });

    expect(await notifyDelivered("tin thử")).toBe(true);
  });

  it("không kênh nào nhận thì chưa gửi", async () => {
    sendPush.mockResolvedValue({ configured: false, sent: 0, removed: 0, failed: 0 });

    expect(await notifyDelivered("tin thử")).toBe(false);
  });
});
