import test from "node:test";
import assert from "node:assert/strict";
import { planRetry, retryNoticeOf, startRetryPatch } from "./retry-lib.mjs";

test("EXT-AUTORETRY planRetry: giãn 3, 6, 12, 24 rồi trần 30 phút; lỗi cần người thì không hẹn", () => {
  const delays = [0, 1, 2, 3, 4, 9].map((retryCount) => planRetry({ isRetryable: true, retryCount, now: 0 }).retryAt / 60_000);
  assert.deepEqual(delays, [3, 6, 12, 24, 30, 30]);
  assert.deepEqual(planRetry({ isRetryable: false, retryCount: 3, now: 5 }), { retryAt: 0, retryCount: 0 });
});

test("EXT-AUTORETRY startRetryPatch: người bấm thì đếm lại, tự chạy thì giữ đếm", () => {
  assert.equal(startRetryPatch({ isManual: true }).retryCount, 0);
  assert.equal("retryCount" in startRetryPatch({ isManual: false }), false);
});

test("EXT-AUTORETRY retryNoticeOf: popup nói đang đợi tới mấy giờ, hay cần người làm gì", () => {
  const retryAt = new Date(2026, 11, 27, 14, 5).getTime();
  assert.match(retryNoticeOf({ status: "error", retryAt, retryCount: 2, lastError: "x" }), /14:05.*lần 2/);
  assert.match(retryNoticeOf({ status: "error", retryAt: 0, lastError: "Hết hạn mức ChatGPT: x" }), /bấm Bắt đầu/);
  assert.match(retryNoticeOf({ status: "error", retryAt, lastError: "Đăng nhập Studio trước" }), /đăng nhập.*tự chạy tiếp/);
  assert.match(retryNoticeOf({ status: "error", lastError: "Studio lỗi, đã thử 3 lần: x" }), /tự thử lại/);
  assert.equal(retryNoticeOf({ status: "running", retryAt: 0 }), "");
  assert.equal(retryNoticeOf({ status: "error", retryAt, stoppedByUser: true }), "");
});
