import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(here, "manifest.json"), "utf8"));

test("AC-9 chỉ còn một thư mục extension, tên hiển thị BI Studio Web", () => {
  const siblings = readdirSync(join(here, ".."));
  assert.deepEqual(siblings, ["web-artist"]);
  assert.equal(manifest.name, "BI Studio Web");
});

test("AC-9 mọi file manifest nhắc tới đều có thật, content script chung nạp trước script từng web", () => {
  const scripts = manifest.content_scripts.flatMap((entry) => entry.js);
  const referenced = [manifest.background.service_worker, manifest.action.default_popup, manifest.options_page, ...scripts, ...manifest.web_accessible_resources.flatMap((entry) => entry.resources)];
  for (const file of referenced) {
    assert.ok(existsSync(join(here, file)), `thiếu ${file}`);
  }

  const byHost = Object.fromEntries(manifest.content_scripts.map((entry) => [entry.matches[0], entry.js]));
  assert.deepEqual(byHost["https://chatgpt.com/*"], ["content-common.js", "chatgpt.js"]);
  assert.deepEqual(byHost["https://gemini.google.com/*"], ["content-common.js", "gemini.js"]);
});

test("AC-9 quyền truy cập đủ cho cả Gemini lẫn ChatGPT", () => {
  assert.ok(manifest.host_permissions.includes("https://gemini.google.com/*"));
  assert.ok(manifest.host_permissions.includes("https://chatgpt.com/*"));
  assert.ok(manifest.web_accessible_resources[0].matches.includes("https://gemini.google.com/*"));
});

test("AC-9 README hướng dẫn cả Windows lẫn Mac và gỡ extension viết cũ", () => {
  const readme = readFileSync(join(here, "README.md"), "utf8");
  assert.match(readme, /## Cài trên Windows/);
  assert.match(readme, /## Cài trên Mac/);
  assert.match(readme, /BI Studio Web Writer/);
});
