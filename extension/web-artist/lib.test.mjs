import test from "node:test";
import assert from "node:assert/strict";
import { aspectLabel, buildDrawPrompt, pickLargestImage, classifyReplyText, clampMessage, progressLabel } from "./lib.mjs";

test("aspectLabel: ngang/dọc/vuông", () => {
  assert.equal(aspectLabel(1280, 768), "ngang 16:9");
  assert.equal(aspectLabel(720, 1280), "dọc 9:16");
  assert.equal(aspectLabel(1000, 1000), "vuông 1:1");
});

test("buildDrawPrompt: giữ prompt, thêm khung và 1 ảnh không chữ", () => {
  const built = buildDrawPrompt({ prompt: " Cảnh chợ đêm ", width: 1280, height: 768 });
  assert.ok(built.startsWith("Cảnh chợ đêm\n"));
  assert.match(built, /1 ảnh/);
  assert.match(built, /ngang 16:9 \(1280x768\)/);
  assert.match(built, /không chữ/);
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
