import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as core from "./lib.mjs";
import * as textLib from "./text-lib.mjs";

const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");

const contentScripts = () => {
  const folder = mkdtempSync(join(tmpdir(), "web-text-content-"));
  const file = join(folder, "content.cjs");
  const names = "chrome, document, HTMLTextAreaElement, Event, KeyboardEvent, Date, setTimeout, clearInterval, setInterval, File, DataTransfer";
  const sources = ["content-common.js", "chatgpt.js"].map(read).join("\n");
  writeFileSync(file, `module.exports = ({ ${names} }, injected) => {\n${sources}\nlibPromise = injected; textLibPromise = injected;\nreturn askTextOnPage;\n};\n`);

  return createRequire(import.meta.url)(file);
};

const factory = contentScripts();
const loadContentScripts = (env) => factory(env, Promise.resolve({ ...core, ...textLib }));

function fakePage({ limit, canAttach, sendLimit = Infinity, ignoresClick = false, onClick = null }) {
  const page = { sent: [], attached: null, text: "" };
  class Area {
    set value(next) { this.current = next.slice(0, limit); }
    get value() { return this.current ?? ""; }
    focus() {}
    dispatchEvent() {}
    closest() { return { get textContent() { return page.attached?.name ?? ""; } }; }
  }
  const composer = new Area();
  const send = {
    get disabled() { return composer.value.length > sendLimit; },
    click() {
      if (ignoresClick) return;
      if (onClick) return onClick({ page, composer });
      page.sent.push({ text: composer.value, file: page.attached });
      page.text = `${composer.value}\n{"bi_answer":"abc","data":{}}`;
      composer.value = "";
    },
  };
  const input = { set files(list) { page.attached = list[0]; }, dispatchEvent() {} };
  const document = {
    querySelector: (selector) => {
      if (selector === "#composer") return composer;
      if (selector === "#send") return send;
      if (selector === 'input[type="file"]') return canAttach ? input : null;
      if (selector === "main") return { get innerText() { return page.text; } };
      return null;
    },
    querySelectorAll: () => [],
    body: { textContent: "" },
  };
  let clock = 0;
  const env = {
    chrome: { runtime: { onMessage: { addListener: () => {} } } }, document, HTMLTextAreaElement: Area, Event: class {}, KeyboardEvent: class {},
    Date: { now: () => (clock += 4000) }, setTimeout: (run) => queueMicrotask(run), clearInterval: () => {}, setInterval: () => 0,
    File: class { constructor(parts, name) { this.name = name; this.content = parts.join(""); } },
    DataTransfer: class { constructor() { this.files = []; this.items = { add: (file) => this.files.push(file) }; } },
  };
  const askTextOnPage = loadContentScripts(env);
  page.elapsed = () => clock;

  return { page, ask: (job) => askTextOnPage({ job, site: { name: "ChatGPT", composer: "#composer", send: "#send", busy: "#busy" } }) };
}

const prompt = `${"x".repeat(120_000)}\nHẾT YÊU CẦU abc`;

test("AC-7 ô chat nhận đủ thì gửi thẳng", async () => {
  const { page, ask } = fakePage({ limit: 1_000_000, canAttach: true });
  const outcome = await ask({ prompt, turnId: "abc" });
  assert.equal(outcome.ok, true);
  assert.equal(page.sent[0].text, prompt);
  assert.equal(page.sent[0].file, null);
});

test("AC-7 ô chat cắt chữ thì gửi truyện dạng tệp đủ nội dung", async () => {
  const { page, ask } = fakePage({ limit: 100_000, canAttach: true });
  const outcome = await ask({ prompt, turnId: "abc" });
  assert.equal(outcome.ok, true);
  assert.equal(page.sent.length, 1);
  assert.equal(page.sent[0].file.content, prompt);
  assert.ok(page.sent[0].text.includes("HẾT YÊU CẦU abc"));
  assert.ok(page.sent[0].text.length < 2000);
});

test("AC-7 không đính kèm được thì báo lỗi, không gửi bản cụt", async () => {
  const { page, ask } = fakePage({ limit: 100_000, canAttach: false });
  const outcome = await ask({ prompt, turnId: "abc" });
  assert.equal(outcome.ok, false);
  assert.equal(page.sent.length, 0);
});

test("AC-7 ô chat nhận đủ nhưng nút gửi bị khoá thì chuyển sang tệp", async () => {
  const { page, ask } = fakePage({ limit: 1_000_000, canAttach: true, sendLimit: 100_000 });
  const outcome = await ask({ prompt, turnId: "abc" });
  assert.equal(outcome.ok, true);
  assert.equal(page.sent.length, 1);
  assert.equal(page.sent[0].file.content, prompt);
});

test("AC-7 bấm gửi mà tin không đi, tệp cũng không đi: báo lỗi ngay, không chờ 12 phút", async () => {
  const { page, ask } = fakePage({ limit: 1_000_000, canAttach: true, ignoresClick: true });
  const outcome = await ask({ prompt, turnId: "abc" });
  assert.equal(outcome.ok, false);
  assert.match(outcome.message, /chưa gửi/);
  assert.ok(page.elapsed() < 5 * 60_000, `đã chờ ${page.elapsed()} ms`);
});

const answer = '{"bi_answer":"abc","data":{}}';
const tooLong = "The message you submitted was too long, please edit it and resubmit.";

const rejectInline = (inline) => ({ page, composer }) => {
  page.sent.push({ text: composer.value, file: page.attached });
  if (page.attached) {
    page.text = `${page.text}\n${composer.value}\n${answer}`;
    composer.value = "";
    return;
  }

  inline({ page, composer });
};

test("trang xoá ô soạn rồi báo quá dài (không có lượt người dùng): chuyển sang tệp", async () => {
  const onClick = rejectInline(({ page, composer }) => { page.text = tooLong; composer.value = ""; });
  const { page, ask } = fakePage({ limit: 1_000_000, canAttach: true, onClick });
  const outcome = await ask({ prompt, turnId: "abc" });
  assert.equal(outcome.answer, answer);
  assert.equal(page.sent.length, 2);
  assert.equal(page.sent[1].file.content, prompt);
});

test("trang hiện lượt người dùng rồi trả lời quá dài: không gửi lời báo về Studio, chuyển sang tệp", async () => {
  const onClick = rejectInline(({ page, composer }) => { page.text = `${composer.value}\n${tooLong}`; composer.value = ""; });
  const { page, ask } = fakePage({ limit: 1_000_000, canAttach: true, onClick });
  const outcome = await ask({ prompt, turnId: "abc" });
  assert.equal(outcome.answer, answer);
  assert.equal(page.sent[1].file.content, prompt);
});

test("trang đã nhận tin mà ô soạn còn chữ: không gửi bản thứ hai", async () => {
  const onClick = ({ page, composer }) => {
    page.sent.push({ text: composer.value, file: page.attached });
    page.text = `${composer.value}\n${answer}`;
  };
  const { page, ask } = fakePage({ limit: 1_000_000, canAttach: true, onClick });
  const outcome = await ask({ prompt, turnId: "abc" });
  assert.equal(outcome.answer, answer);
  assert.equal(page.sent.length, 1);
  assert.equal(page.attached, null);
});

test("ô soạn trống mà khung chat không có mã lượt thì chưa tính là đã gửi", async () => {
  const onClick = rejectInline(({ composer }) => { composer.value = ""; });
  const { page, ask } = fakePage({ limit: 1_000_000, canAttach: true, onClick });
  const outcome = await ask({ prompt, turnId: "abc" });
  assert.equal(outcome.answer, answer);
  assert.equal(page.sent[1].file.content, prompt);
});
