import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendNotification = vi.fn();
const deleteWhere = vi.fn(async () => undefined);
let rows: { endpoint: string; p256dh: string; auth: string }[] = [];

vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification } }));
vi.mock("@/db", () => ({
  db: () => ({ select: () => ({ from: async () => rows }), delete: () => ({ where: deleteWhere }) }),
}));

import { sendWebPush } from "./send";

const MESSAGE = { title: "t", body: "b", url: "/" };
const sub = (endpoint: string) => ({ endpoint, p256dh: "k", auth: "a" });

describe("sendWebPush", () => {
  beforeEach(() => {
    sendNotification.mockReset();
    deleteWhere.mockClear();
    rows = [sub("https://push/ok"), sub("https://push/gone"), sub("https://push/flaky")];
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    vi.stubEnv("VAPID_SUBJECT", "mailto:a@b.c");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("thiếu khoá VAPID thì bỏ qua im lặng, không đụng DB hay web-push", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect(await sendWebPush(MESSAGE)).toEqual({ configured: false, sent: 0, removed: 0, failed: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("410 xoá subscription, lỗi tạm thời giữ lại, máy còn lại vẫn nhận", async () => {
    sendNotification.mockImplementation(async (s: { endpoint: string }) => {
      if (s.endpoint.endsWith("gone")) throw Object.assign(new Error("gone"), { statusCode: 410 });
      if (s.endpoint.endsWith("flaky")) throw Object.assign(new Error("busy"), { statusCode: 503 });
    });
    expect(await sendWebPush(MESSAGE)).toEqual({ configured: true, sent: 1, removed: 1, failed: 1 });
    expect(deleteWhere).toHaveBeenCalledTimes(1);
  });

  it("lỗi mạng không có statusCode không làm ném lỗi và không xoá", async () => {
    sendNotification.mockRejectedValue(new Error("ECONNRESET"));
    expect(await sendWebPush(MESSAGE)).toEqual({ configured: true, sent: 0, removed: 0, failed: 3 });
    expect(deleteWhere).not.toHaveBeenCalled();
  });
});
