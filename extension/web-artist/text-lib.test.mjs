import test from "node:test";
import assert from "node:assert/strict";
import { envelopeJson, interpretTextResult, isComposerComplete, planAfterTextOutcome, replyAfterSentinel, textVerdict } from "./text-lib.mjs";

test("AC-7 đủ độ dài và đoạn cuối mới tính là đã nhập", () => {
  const prompt = `${"truyện dài ".repeat(12_000)}HẾT YÊU CẦU abc`;
  assert.ok(prompt.length > 100_000);
  assert.equal(isComposerComplete(prompt, prompt.replaceAll(" ", "\n")), true);
  assert.equal(isComposerComplete(prompt, prompt.slice(0, 100_000)), false);
  assert.equal(isComposerComplete(prompt, prompt.replace("HẾT YÊU CẦU abc", "HẾT YÊU CẦU ab_")), false);
  assert.equal(isComposerComplete(prompt, ""), false);
});

test("AC-8 chỉ nhận JSON đúng mã lượt; prompt vọng lại và JSON cụt thì không", () => {
  const good = '{"bi_answer":"abc","data":{"title":"x }"}}';
  assert.equal(envelopeJson(`dặn: khoá bi_answer giữ mã abc\n${good}`, "abc"), good);
  assert.equal(envelopeJson(good, "khac"), null);
  assert.equal(envelopeJson('{"bi_answer":"abc","data":{"title":"x"', "abc"), null);
});

test("chữ trả lời chỉ tính sau dòng kết của prompt", () => {
  assert.equal(replyAfterSentinel("", "story thử lại sau\nHẾT YÊU CẦU abc\nchào", "abc"), "\nchào");
});

test("đang nghĩ thì không coi chữ đứng yên là câu trả lời", () => {
  assert.equal(textVerdict({ json: null, tail: "Thinking", stableMs: 120_000, isBusy: true }), "wait");
  assert.equal(textVerdict({ json: null, tail: "xin lỗi", stableMs: 120_000, isBusy: false }), "plain");
});

test("trả lời của /result và kế hoạch sau lượt chữ", () => {
  assert.equal(interpretTextResult(409, { error: "cũ" }).kind, "abandoned");
  assert.equal(interpretTextResult(500, null).kind, "retry");
  assert.equal(interpretTextResult(200, { done: true }).kind, "done");
  assert.equal(interpretTextResult(200, { done: false, job: { turnId: "t" } }).kind, "job");
  const limit = planAfterTextOutcome({ outcome: { ok: false, kind: "limit", message: "m" }, state: { failures: 0 }, now: 1000 });
  assert.ok(limit.patch.textPausedUntil > 1000);
  assert.equal(limit.stopMessage, null);
  assert.ok(planAfterTextOutcome({ outcome: { ok: false, kind: "failed", message: "captcha" }, state: { failures: 2 }, now: 0 }).stopMessage);
});
