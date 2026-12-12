import { describe, expect, it } from "vitest";
import { detectPushSupport, urlBase64ToBytes } from "./support";

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
const IPAD_DESKTOP_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15";
const CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36";

describe("detectPushSupport", () => {
  it("iPhone mở trong Safari (chưa cài) → hướng dẫn thêm vào màn hình chính", () => {
    expect(detectPushSupport({ userAgent: IPHONE_UA, maxTouchPoints: 5, standalone: false, hasPushApi: false })).toBe("ios-install");
  });

  it("iPad giả máy tính (UA Macintosh + cảm ứng) cũng là iOS", () => {
    expect(detectPushSupport({ userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 5, standalone: false, hasPushApi: false })).toBe("ios-install");
  });

  it("iPhone đã cài lên màn hình chính và có Push API → dùng được", () => {
    expect(detectPushSupport({ userAgent: IPHONE_UA, maxTouchPoints: 5, standalone: true, hasPushApi: true })).toBe("ready");
  });

  it("iPhone standalone nhưng iOS cũ không có Push API → không hỗ trợ", () => {
    expect(detectPushSupport({ userAgent: IPHONE_UA, maxTouchPoints: 5, standalone: true, hasPushApi: false })).toBe("unsupported");
  });

  it("máy tính có Push API → dùng được không cần cài", () => {
    expect(detectPushSupport({ userAgent: CHROME_UA, maxTouchPoints: 0, standalone: false, hasPushApi: true })).toBe("ready");
  });

  it("trình duyệt không có Push API → không hỗ trợ", () => {
    expect(detectPushSupport({ userAgent: CHROME_UA, maxTouchPoints: 0, standalone: false, hasPushApi: false })).toBe("unsupported");
  });
});

describe("urlBase64ToBytes", () => {
  it("giải mã base64url (không đệm, dùng - và _) sang byte", () => {
    expect([...urlBase64ToBytes("-_8")]).toEqual([251, 255]);
  });
});
