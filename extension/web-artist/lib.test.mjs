import test from "node:test";
import * as lib from "./lib.mjs";
import assert from "node:assert/strict";
import {
  buildDrawPrompt, pickLargestImage, classifyReplyText, clampMessage, progressLabel, interpretNextReply, planActiveWait, isAllowedImageHost,
  trackStable, hasHeldFor, frameLabel, isTransientStatus, runStatusFor, settleRun, nextErrorStreakAfter, pickNewArtwork, newReplyText, chatWindowBounds,
  interpretWriteNextReply, routeWork, needsImageReply, newStoryJson, writeVerdict, interpretWriteResult, planAfterWriteFailure, activeKindOf,
  summarizeProgress, badgeLabelFor, WRITE_SITES, STORY_MIN_CHARS,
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

test("planActiveWait: không có việc dở, đang chờ, hết hạn", () => {
  const waitMs = 8 * 60000;
  const active = { videoId: 1, file: "a.jpg", token: "t", tabId: 3, startedAt: 1000 };
  assert.deepEqual(planActiveWait(null, 5000, waitMs), { action: "none" });
  assert.deepEqual(planActiveWait(active, 5000, waitMs), { action: "wait", remainingMs: waitMs - 4000 });
  assert.equal(planActiveWait(active, 1000 + waitMs + 1, waitMs).action, "expired");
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

const writeJob = { chapterId: 12, title: "Chương 12", prompt: "p" };
const imageJob = { videoId: 7, file: "a.jpg", prompt: "p", done: 0, total: 3 };

test("AC-1 interpretWriteNextReply: có chương, hết chương, lỗi máy chủ, lỗi mạng, thân không đọc được; server cũ chưa có API viết (404) coi như hết việc", () => {
  assert.deepEqual(interpretWriteNextReply(200, { job: writeJob }), { kind: "job", job: writeJob });
  assert.deepEqual(interpretWriteNextReply(200, { job: null }), { kind: "idle" });
  assert.equal(interpretWriteNextReply(500, { error: "db down" }).kind, "error");
  assert.match(interpretWriteNextReply(500, { error: "db down" }).message, /db down/);
  assert.equal(interpretWriteNextReply(0, null).kind, "error");
  assert.equal(interpretWriteNextReply(200, null).kind, "error");
  assert.equal(interpretWriteNextReply(403, {}).kind, "error");
  assert.deepEqual(interpretWriteNextReply(404, {}), { kind: "idle" });
});

test("AC-1 routeWork: việc viết đi trước việc vẽ, hết việc viết mới tới việc vẽ, chỉ hỏi /next vẽ khi không có việc viết", () => {
  const writing = { kind: "job", job: writeJob };
  const drawing = { kind: "job", job: imageJob };
  assert.equal(needsImageReply(writing), false);
  assert.equal(needsImageReply({ kind: "idle" }), true);
  assert.equal(needsImageReply({ kind: "error", message: "x" }), true);
  assert.deepEqual(routeWork(writing, null), { kind: "write", job: writeJob });
  assert.deepEqual(routeWork(writing, drawing), { kind: "write", job: writeJob });
  assert.deepEqual(routeWork({ kind: "idle" }, drawing), { kind: "image", job: imageJob });
});

test("AC-1 routeWork: không có việc nào thì chờ theo gợi ý của vẽ hoặc báo hết việc", () => {
  assert.deepEqual(routeWork({ kind: "idle" }, { kind: "wait", ms: 30000 }), { kind: "wait", ms: 30000 });
  assert.deepEqual(routeWork({ kind: "idle" }, { kind: "idle" }), { kind: "idle" });
});

test("AC-2 routeWork: viết lỗi mà vẽ có việc thì vẫn vẽ; vẽ lỗi mà viết có việc thì vẫn viết; viết lỗi một mình không phải lỗi vòng", () => {
  const broken = { kind: "error", message: "Studio trả HTTP 500" };
  assert.deepEqual(routeWork(broken, { kind: "job", job: imageJob }), { kind: "image", job: imageJob });
  assert.deepEqual(routeWork({ kind: "job", job: writeJob }, broken), { kind: "write", job: writeJob });
  assert.deepEqual(routeWork(broken, { kind: "idle" }), { kind: "idle", warning: broken.message });
  assert.deepEqual(routeWork(broken, { kind: "wait", ms: 9000 }), { kind: "wait", ms: 9000, warning: broken.message });
  assert.deepEqual(routeWork({ kind: "idle" }, broken), broken);
  assert.equal(routeWork(broken, broken).kind, "error");
});

test("WEB-EXT-ONE-F3 hết lượt viết chỉ tạm ngưng việc viết (có hạn thử lại), không dừng vòng lặp", () => {
  const now = 1_000_000;
  const plan = lib.planAfterWriteOutcome({ outcome: { ok: false, kind: "limit", message: "hết lượt" }, state: { failures: 0, storiesDone: 2 }, now });
  assert.equal(plan.stopMessage, null);
  assert.ok(plan.patch.writePausedUntil > now);
  assert.equal(lib.isWritePaused({ writePausedUntil: plan.patch.writePausedUntil }, now), true);
  assert.equal(lib.isWritePaused({ writePausedUntil: plan.patch.writePausedUntil }, plan.patch.writePausedUntil + 1), false);
  assert.equal(lib.isWritePaused({}, now), false);
  assert.equal(lib.shouldAskWrite({ writeEnabled: true, writePausedUntil: now + 5 }, now), false);
  assert.equal(lib.shouldAskWrite({ writeEnabled: true, writePausedUntil: 0 }, now), true);
  assert.equal(lib.shouldAskWrite({ writeEnabled: false, writePausedUntil: 0 }, now), false);
});

test("WEB-EXT-ONE-F3 kết quả viết khác: xong tăng đếm truyện, bỏ chương không tính lỗi, dừng do người bấm không đụng đếm lỗi, lỗi thường dừng sau 3 lần", () => {
  const state = { failures: 2, storiesDone: 4 };
  const done = lib.planAfterWriteOutcome({ outcome: { ok: true, words: 5000 }, state, now: 1 });
  assert.deepEqual([done.patch.storiesDone, done.patch.failures, done.stopMessage], [5, 0, null]);
  const abandoned = lib.planAfterWriteOutcome({ outcome: { ok: false, abandoned: true, message: "khoá" }, state, now: 1 });
  assert.equal(abandoned.stopMessage, null);
  assert.equal(abandoned.patch.failures, undefined);
  const stopped = lib.planAfterWriteOutcome({ outcome: { ok: false, stopped: true }, state, now: 1 });
  assert.equal(stopped.stopMessage, null);
  assert.equal(stopped.patch.failures, undefined);
  const failed = lib.planAfterWriteOutcome({ outcome: { ok: false, kind: "failed", message: "x" }, state, now: 1 });
  assert.equal(failed.patch.failures, 3);
  assert.match(failed.stopMessage, /3 lỗi liên tiếp/);
});

test("WEB-EXT-ONE-minor link Gemini mặc định không cố định chỉ số tài khoản /u/6/", () => {
  assert.equal(lib.SETTINGS_DEFAULTS.geminiUrl, "https://gemini.google.com/app");
});

const longContent = Array.from({ length: 300 }, (_, index) => `câu ${index} của truyện`).join(" ");
const storyJson = JSON.stringify({ title: "Tên truyện", content: longContent });
const echoedTemplate = '{"title": "<tên truyện>", "content": "<toàn bộ truyện, các đoạn cách nhau bằng \\n\\n>"}';

test("AC-3 newStoryJson: lấy JSON truyện trong chữ mới, bỏ khung mẫu do prompt vọng lại và nhãn giao diện", () => {
  const baseline = "Xin chào\nBạn muốn hỏi gì?";
  const current = `${baseline}\nĐỊNH DẠNG TRẢ VỀ ${echoedTemplate}\nGemini đã nói\njson\nCopy code\n${storyJson}\nSao chép`;
  assert.equal(newStoryJson(baseline, current), storyJson);
  assert.ok(longContent.length >= STORY_MIN_CHARS);
});

test("AC-3 newStoryJson: chỉ có khung mẫu, JSON dở dang khi web còn viết, hoặc chữ thường thì chưa có truyện", () => {
  assert.equal(newStoryJson("", `prompt ${echoedTemplate}`), null);
  assert.equal(newStoryJson("", `Gemini đã nói ${storyJson.slice(0, storyJson.length - 20)}`), null);
  assert.equal(newStoryJson("", "Mình đã hiểu yêu cầu."), null);
  assert.equal(newStoryJson("", ""), null);
});

test("AC-3 newStoryJson: dấu ngoặc nhọn và dấu nháy trong chữ truyện không làm hỏng việc cân ngoặc", () => {
  const tricky = JSON.stringify({ content: `${longContent} Ông nói: "{không sao}" rồi cười } {` });
  assert.equal(newStoryJson("", `lời dẫn { lạc\n${tricky}\nxong`), tricky);
});

test("AC-3 newStoryJson: hồi cũ đã có trong chat không bị lấy lại khi trang vẽ lại và mất tiền tố snapshot", () => {
  const partOne = JSON.stringify({ content: `${longContent} hồi một` });
  const partTwo = JSON.stringify({ content: `${longContent} hồi hai dài hơn nữa ${longContent}` });
  const baseline = `Gemini đã nói ${partOne}`;
  const redrawn = `Menu mới\nGemini đã nói ${partOne}\nViết tiếp\nGemini đã nói ${partTwo}`;
  assert.equal(newStoryJson(baseline, redrawn), partTwo);
  assert.equal(newStoryJson(baseline, baseline), null);
});

test("AC-3 writeVerdict: JSON đủ phải đứng yên 8 giây và hết nút Dừng; kẹt nút Dừng giả thì 30 giây vẫn nhận", () => {
  const json = storyJson;
  assert.equal(writeVerdict({ json, tail: "", stableMs: 2000, isBusy: false }), "wait");
  assert.equal(writeVerdict({ json, tail: "", stableMs: 8000, isBusy: false }), "json");
  assert.equal(writeVerdict({ json, tail: "", stableMs: 8000, isBusy: true }), "wait");
  assert.equal(writeVerdict({ json, tail: "", stableMs: 30000, isBusy: true }), "json");
});

test("AC-3 writeVerdict: báo hết lượt cần đứng yên 9 giây; trả lời chữ thường không JSON phải đứng yên lâu mới trả về để server từ chối", () => {
  const notice = "You've reached your usage limit. Try again later.";
  assert.equal(writeVerdict({ json: null, tail: notice, stableMs: 3000, isBusy: false }), "wait");
  assert.equal(writeVerdict({ json: null, tail: notice, stableMs: 9000, isBusy: false }), "limit");
  const prose = "Đây là bản tóm tắt thay vì JSON. ".repeat(20);
  assert.equal(writeVerdict({ json: null, tail: prose, stableMs: 60000, isBusy: false }), "wait");
  assert.equal(writeVerdict({ json: null, tail: prose, stableMs: 90000, isBusy: false }), "plain");
  assert.equal(writeVerdict({ json: null, tail: prose, stableMs: 300000, isBusy: true }), "plain");
  assert.equal(writeVerdict({ json: null, tail: "", stableMs: 300000, isBusy: false }), "wait");
});

test("AC-3 writeVerdict: truyện có câu thoại 'thử lại sau' không bị coi là báo hết lượt khi đã có JSON", () => {
  assert.equal(writeVerdict({ json: storyJson, tail: "Ông bảo: thử lại sau nhé.", stableMs: 8000, isBusy: false }), "json");
});

test("AC-4 interpretWriteResult: tiếp hồi kế, xong, chương bị khoá hoặc đã có truyện, bị từ chối, lỗi tạm", () => {
  assert.deepEqual(interpretWriteResult(200, { done: false, prompt: "tiếp", words: 900 }), { kind: "continue", prompt: "tiếp", words: 900 });
  assert.deepEqual(interpretWriteResult(200, { done: true, videoId: 5, words: 5200 }), { kind: "done", words: 5200 });
  assert.equal(interpretWriteResult(409, { error: "đang khoá", abandoned: true }).kind, "abandoned");
  assert.match(interpretWriteResult(422, { error: "quá ngắn" }).message, /quá ngắn/);
  assert.equal(interpretWriteResult(422, { error: "quá ngắn" }).kind, "rejected");
  assert.equal(interpretWriteResult(500, {}).kind, "retry");
  assert.equal(interpretWriteResult(0, null).kind, "retry");
  assert.equal(interpretWriteResult(200, { done: false }).kind, "rejected");
});

test("AC-4 planAfterWriteFailure: Gemini hỏng thì sang ChatGPT viết lại từ đầu; cả hai hỏng thì bỏ chương; cả hai hết lượt thì dừng; 409 bỏ ngay", () => {
  assert.deepEqual(WRITE_SITES, ["gemini", "chatgpt"]);
  assert.deepEqual(planAfterWriteFailure({ siteIndex: 0, kind: "failed", priorKinds: [] }), { action: "switch", siteIndex: 1 });
  assert.deepEqual(planAfterWriteFailure({ siteIndex: 1, kind: "failed", priorKinds: ["limit"] }), { action: "give-up" });
  assert.deepEqual(planAfterWriteFailure({ siteIndex: 1, kind: "limit", priorKinds: ["limit"] }), { action: "stop-limit" });
  assert.deepEqual(planAfterWriteFailure({ siteIndex: 0, kind: "abandoned", priorKinds: [] }), { action: "abandon" });
  assert.deepEqual(planAfterWriteFailure({ siteIndex: 1, kind: "abandoned", priorKinds: ["failed"] }), { action: "abandon" });
});

test("AC-5 activeKindOf: việc dở trong storage là vẽ, viết hay không có; bản ghi cũ không có loại là vẽ", () => {
  assert.equal(activeKindOf(null), "none");
  assert.equal(activeKindOf(undefined), "none");
  assert.equal(activeKindOf({ videoId: 1, file: "a.jpg", token: "t", tabId: 2, startedAt: 1 }), "draw");
  assert.equal(activeKindOf({ kind: "draw", videoId: 1 }), "draw");
  assert.equal(activeKindOf({ kind: "write", job: writeJob, siteIndex: 0, part: 2 }), "write");
});

test("AC-5 planActiveWait dùng được cho việc viết: còn hạn thì chờ tiếp, quá hạn thì bỏ", () => {
  const waitMs = 30 * 60000;
  const active = { kind: "write", token: "w1", tabId: 4, startedAt: 1000 };
  assert.deepEqual(planActiveWait(active, 61000, waitMs), { action: "wait", remainingMs: waitMs - 60000 });
  assert.equal(planActiveWait(active, 1000 + waitMs, waitMs).action, "expired");
});

test("AC-6 summarizeProgress: popup hiện cả ảnh x/N và truyện (chương, hồi, web, số từ, số truyện đã xong)", () => {
  const idle = summarizeProgress({ status: "idle", done: 0, total: 0, write: null, storiesDone: 0, lastError: "" });
  assert.deepEqual(idle, { imageLine: "", writeLine: "", doneLine: "", errorLine: "" });
  const busy = summarizeProgress({
    status: "running", done: 2, total: 10, storiesDone: 3, lastError: "Studio chậm",
    write: { chapterId: 12, title: "Mưa cuối thu", part: 2, site: "gemini", words: 1800 },
  });
  assert.equal(busy.imageLine, "Ảnh: 2/10");
  assert.equal(busy.writeLine, "Đang viết: Mưa cuối thu — hồi 2 trên Gemini, 1800 từ");
  assert.equal(busy.doneLine, "Đã viết xong 3 truyện");
  assert.equal(busy.errorLine, "Studio chậm");
  const noTitle = summarizeProgress({ status: "running", done: 0, total: 0, storiesDone: 0, write: { chapterId: 9, part: 1, site: "chatgpt", words: 0 } });
  assert.equal(noTitle.writeLine, "Đang viết: chương 9 — hồi 1 trên ChatGPT");
});

test("AC-6 badgeLabelFor: đang viết hiện hồi, đang vẽ hiện x/N, không chạy thì rỗng", () => {
  assert.equal(badgeLabelFor({ status: "running", work: "write", write: { part: 3 }, done: 1, total: 4 }), "H3");
  assert.equal(badgeLabelFor({ status: "running", work: "image", done: 1, total: 4 }), "1/4");
  assert.equal(badgeLabelFor({ status: "running", work: null, done: 0, total: 0 }), "");
  assert.equal(badgeLabelFor({ status: "stopped", work: "write", write: { part: 3 } }), "");
});

test("WEB-EXT-ONE-R2 Bắt đầu do người bấm xoá mốc tạm ngưng viết; tự khởi động theo alarm thì giữ mốc", () => {
  const manual = lib.startPatch({ isManual: true });
  assert.equal(manual.writePausedUntil, 0);
  assert.equal(manual.status, "running");
  const automatic = lib.startPatch({ isManual: false });
  assert.equal("writePausedUntil" in automatic, false);
  assert.equal(automatic.status, "running");
});

test("EXT-AUTORETRY planRetry: giãn 3, 6, 12, 24 rồi trần 30 phút; lỗi cần người thì không hẹn", () => {
  const delays = [0, 1, 2, 3, 4, 9].map((retryCount) => lib.planRetry({ isRetryable: true, retryCount, now: 0 }).retryAt / 60_000);
  assert.deepEqual(delays, [3, 6, 12, 24, 30, 30]);
  assert.deepEqual(lib.planRetry({ isRetryable: false, retryCount: 3, now: 5 }), { retryAt: 0, retryCount: 0 });
});

test("EXT-AUTORETRY retryNoticeOf: popup nói đang đợi tới mấy giờ, hay cần người làm gì", () => {
  const retryAt = new Date(2026, 11, 27, 14, 5).getTime();
  assert.match(lib.retryNoticeOf({ status: "error", retryAt, retryCount: 2, lastError: "x" }), /14:05.*lần 2/);
  assert.match(lib.retryNoticeOf({ status: "error", retryAt: 0, lastError: "Đăng nhập Studio trước" }), /bấm Bắt đầu/);
  assert.match(lib.retryNoticeOf({ status: "error", lastError: "Studio lỗi, đã thử 3 lần: x" }), /tự thử lại/);
  assert.equal(lib.retryNoticeOf({ status: "running", retryAt: 0 }), "");
  assert.equal(lib.retryNoticeOf({ status: "error", retryAt, stoppedByUser: true }), "");
});
