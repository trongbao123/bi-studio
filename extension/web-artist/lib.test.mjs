import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDrawPrompt, pickLargestImage, classifyReplyText, clampMessage, progressLabel, interpretNextReply, planActiveDraw, isAllowedImageHost,
  trackStable, hasHeldFor, frameLabel, isTransientStatus, runStatusFor, settleRun, nextErrorStreakAfter, pickNewArtwork, newReplyText, chatWindowBounds,
} from "./lib.mjs";

test("frameLabel: nhãn theo tỉ lệ server giao, tỉ lệ lạ -> null", () => {
  assert.equal(frameLabel("16:9"), "ngang 16:9");
  assert.equal(frameLabel("9:16"), "dọc 9:16");
  assert.equal(frameLabel("1:1"), "vuông 1:1");
  assert.equal(frameLabel("4:3"), null);
  assert.equal(frameLabel(undefined), null);
});

test("buildDrawPrompt: giữ prompt, thêm khung đúng tỉ lệ server giao, 1 ảnh không chữ", () => {
  const built = buildDrawPrompt({ prompt: " Cảnh chợ đêm ", width: 1280, height: 768, aspect: "16:9" });
  assert.ok(built.startsWith("Cảnh chợ đêm\n"));
  assert.match(built, /1 ảnh/);
  assert.match(built, /ngang 16:9 \(1280x768\)/);
  assert.match(built, /không chữ/);
});

test("buildDrawPrompt: ảnh dọc 768x1408 không bao giờ ra câu khung vuông hay undefined", () => {
  const built = buildDrawPrompt({ prompt: "Người kể", width: 768, height: 1408, aspect: "9:16" });
  assert.match(built, /dọc 9:16 \(768x1408\)/);
  assert.doesNotMatch(built, /undefined|vuông/);
});

test("buildDrawPrompt: thiếu kích thước hoặc tỉ lệ thì bỏ câu khung (prompt đã có chỉ thị khung từ server)", () => {
  for (const job of [{ prompt: "p" }, { prompt: "p", width: 1280 }, { prompt: "p", width: 0, height: 0, aspect: "16:9" }, { prompt: "p", width: 100, height: 100 }]) {
    const built = buildDrawPrompt(job);
    assert.doesNotMatch(built, /undefined|khung|NaN/);
    assert.match(built, /1 ảnh/);
  }
});

test("interpretNextReply: có việc, hết việc thật, còn mục bị giữ, lỗi máy chủ", () => {
  const job = { videoId: 1, file: "a.jpg", prompt: "p", done: 0, total: 1 };
  assert.deepEqual(interpretNextReply(200, { job, waiting: 0, retryAfterMs: 30000 }), { kind: "job", job });
  assert.deepEqual(interpretNextReply(200, { job: null, waiting: 0, retryAfterMs: 30000 }), { kind: "idle" });
  assert.deepEqual(interpretNextReply(200, { job: null, waiting: 2, retryAfterMs: 30000 }), { kind: "wait", ms: 30000 });
  assert.equal(interpretNextReply(500, { error: "db down" }).kind, "error");
  assert.match(interpretNextReply(500, { error: "db down" }).message, /db down/);
  assert.equal(interpretNextReply(502, {}).kind, "error");
  assert.equal(interpretNextReply(200, undefined).kind, "error");
});

test("interpretNextReply: thời gian chờ bị kẹp 5 giây..5 phút, thiếu thì mặc định 60 giây", () => {
  assert.equal(interpretNextReply(200, { job: null, waiting: 1, retryAfterMs: 1 }).ms, 5000);
  assert.equal(interpretNextReply(200, { job: null, waiting: 1, retryAfterMs: 9e9 }).ms, 300000);
  assert.equal(interpretNextReply(200, { job: null, waiting: 1 }).ms, 60000);
});

test("planActiveDraw: không có việc dở, đang chờ, hết hạn", () => {
  const waitMs = 8 * 60000;
  const active = { videoId: 1, file: "a.jpg", token: "t", tabId: 3, startedAt: 1000 };
  assert.deepEqual(planActiveDraw(null, 5000, waitMs), { action: "none" });
  assert.deepEqual(planActiveDraw(active, 5000, waitMs), { action: "wait", remainingMs: waitMs - 4000 });
  assert.equal(planActiveDraw(active, 1000 + waitMs + 1, waitMs).action, "expired");
});

test("isAllowedImageHost: chỉ https của ChatGPT/OpenAI", () => {
  assert.equal(isAllowedImageHost("https://chatgpt.com/backend-api/estuary/content?id=1"), true);
  assert.equal(isAllowedImageHost("https://files.oaiusercontent.com/x.png"), true);
  assert.equal(isAllowedImageHost("https://cdn.openai.com/x.png"), true);
  assert.equal(isAllowedImageHost("http://chatgpt.com/x.png"), false);
  assert.equal(isAllowedImageHost("https://evil.example/x.png"), false);
  assert.equal(isAllowedImageHost("https://chatgpt.com.evil.example/x.png"), false);
  assert.equal(isAllowedImageHost("https://notoaiusercontent.com/x.png"), false);
  assert.equal(isAllowedImageHost("not a url"), false);
});

test("trackStable/hasHeldFor: đo bằng thời gian thực, không đếm số lượt poll", () => {
  let tracker = trackStable(null, "a", 1000);
  assert.equal(hasHeldFor(tracker, 1000, 4500), false);
  tracker = trackStable(tracker, "a", 70000);
  assert.equal(hasHeldFor(tracker, 70000, 4500), true);
  tracker = trackStable(tracker, "b", 71000);
  assert.deepEqual(tracker, { key: "b", since: 71000 });
  assert.equal(hasHeldFor(tracker, 71000, 4500), false);
  assert.equal(hasHeldFor(null, 71000, 4500), false);
});

test("pickLargestImage: lấy diện tích lớn nhất, bỏ ảnh nhỏ và thiếu src", () => {
  const picked = pickLargestImage([
    { src: "a", width: 64, height: 64 },
    { src: "b", width: 1024, height: 1024 },
    { src: "c", width: 1536, height: 1024 },
    { src: "", width: 4000, height: 4000 },
  ]);
  assert.equal(picked.src, "c");
});

test("pickLargestImage: biên cạnh ngắn 255 loại, 256 nhận; rỗng -> null", () => {
  assert.equal(pickLargestImage([{ src: "x", width: 255, height: 900 }]), null);
  assert.equal(pickLargestImage([{ src: "x", width: 256, height: 900 }]).src, "x");
  assert.equal(pickLargestImage([]), null);
  assert.equal(pickLargestImage(undefined), null);
});

test("classifyReplyText: hạn mức, từ chối, chưa rõ", () => {
  assert.equal(classifyReplyText("You've reached the image generation limit. Try again in 3 hours."), "limit");
  assert.equal(classifyReplyText("Bạn đã đạt giới hạn tạo ảnh, thử lại sau 4 giờ"), "limit");
  assert.equal(classifyReplyText("I can't create that image because it violates our content policies."), "failed");
  assert.equal(classifyReplyText("Đang tạo hình ảnh..."), null);
  assert.equal(classifyReplyText(undefined), null);
});

test("clampMessage và progressLabel", () => {
  assert.equal(clampMessage("x".repeat(600)).length, 500);
  assert.equal(progressLabel(3, 70), "3/70");
  assert.equal(progressLabel(0, 0), "");
});

test("isTransientStatus: lỗi mạng (0) và 5xx thử lại được, 4xx thì không", () => {
  assert.equal(isTransientStatus(0), true);
  assert.equal(isTransientStatus(500), true);
  assert.equal(isTransientStatus(503), true);
  assert.equal(isTransientStatus(200), false);
  assert.equal(isTransientStatus(409), false);
  assert.equal(isTransientStatus(401), false);
});

test("interpretNextReply: lỗi mạng (status 0) là error nói rõ không kết nối được, không phải hết việc", () => {
  const reply = interpretNextReply(0, null);
  assert.equal(reply.kind, "error");
  assert.match(reply.message, /kết nối/);
});

test("interpretNextReply: 200 mà thân không phải JSON (null) là error, không phải idle", () => {
  assert.equal(interpretNextReply(200, null).kind, "error");
  assert.equal(interpretNextReply(200, {}).kind, "idle");
});

test("runStatusFor: chỉ đọc, gọi hai lần vẫn thấy kết quả; settleRun mới xoá và chỉ đúng token", () => {
  const run = { token: "t1", outcome: { ok: true, base64: "x" } };
  assert.deepEqual(runStatusFor(run, "t1"), { state: "done", outcome: run.outcome });
  assert.deepEqual(runStatusFor(run, "t1"), { state: "done", outcome: run.outcome });
  assert.deepEqual(runStatusFor(run, "other"), { state: "none" });
  assert.deepEqual(runStatusFor(null, "t1"), { state: "none" });
  assert.deepEqual(runStatusFor({ token: "t1", outcome: null }, "t1"), { state: "running" });
  assert.equal(settleRun(run, "t1"), null);
  assert.equal(settleRun(run, "other"), run);
});

test("nextErrorStreakAfter: lỗi cộng dồn, trả lời khác lỗi xoá đếm", () => {
  assert.equal(nextErrorStreakAfter(0, { kind: "error", message: "x" }), 1);
  assert.equal(nextErrorStreakAfter(2, { kind: "error", message: "x" }), 3);
  assert.equal(nextErrorStreakAfter(2, { kind: "wait", ms: 1 }), 0);
  assert.equal(nextErrorStreakAfter(2, { kind: "idle" }), 0);
});

test("pickNewArtwork: bỏ ảnh đã có trước khi gửi prompt, lấy ảnh mới lớn nhất (trang không có khung lượt, ảnh blob)", () => {
  const known = new Set(["blob:https://chatgpt.com/cu"]);
  const picked = pickNewArtwork([
    { src: "blob:https://chatgpt.com/cu", width: 2000, height: 2000 },
    { src: "blob:https://chatgpt.com/moi", width: 1672, height: 941 },
    { src: "https://chatgpt.com/avatar.png", width: 64, height: 64 },
  ], known);
  assert.equal(picked.src, "blob:https://chatgpt.com/moi");
  assert.equal(pickNewArtwork([{ src: "blob:https://chatgpt.com/cu", width: 2000, height: 2000 }], known), null);
});

test("newReplyText: phần chữ mới sau khi gửi; trang đổi hẳn thì lấy đuôi", () => {
  assert.equal(newReplyText("cu", "cu va moi"), " va moi");
  assert.equal(newReplyText("abc", "xyz").length <= 600, true);
  assert.equal(newReplyText("abc", "x".repeat(900)).length, 600);
});

test("chatWindowBounds: cửa sổ gọn đặt sát góc phải cửa sổ Chrome đang dùng; không biết cửa sổ thì góc mặc định", () => {
  const bounds = chatWindowBounds({ left: 0, top: 0, width: 1920, height: 1040 });
  assert.equal(bounds.width, 440);
  assert.equal(bounds.height, 660);
  assert.equal(bounds.left, 1920 - 440 - 16);
  assert.equal(bounds.top, 96);
  assert.deepEqual(chatWindowBounds(null), { left: 40, top: 96, width: 440, height: 660 });
  const small = chatWindowBounds({ left: 100, top: 50, width: 300, height: 400 });
  assert.equal(small.left, 100);
});
