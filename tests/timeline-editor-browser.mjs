// Run against a disposable local video fixture with the seeded QC proposal described below.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import postgres from "postgres";

const { TIMELINE_TEST_URL, TIMELINE_TEST_DATABASE_URL, TIMELINE_TEST_MEDIA, TIMELINE_TEST_SCENE, TIMELINE_TEST_CHROME, TIMELINE_TEST_AUTH } = process.env;
const url = new URL(TIMELINE_TEST_URL);
const database = new URL(TIMELINE_TEST_DATABASE_URL);
const loopback = new Set(["127.0.0.1", "localhost"]);
assert(loopback.has(url.hostname) && loopback.has(database.hostname), "Use only a disposable local fixture.");
const videoId = Number(url.pathname.split("/").at(-1));
assert(Number.isSafeInteger(videoId) && videoId > 0, "The fixture URL must specify a video ID.");
const media = await readFile(TIMELINE_TEST_MEDIA);
const db = postgres(database.href, { max: 1 });
const browser = await chromium.launch({ executablePath: TIMELINE_TEST_CHROME });
let continueApply;

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 940 },
    extraHTTPHeaders: { Authorization: `Basic ${Buffer.from(TIMELINE_TEST_AUTH).toString("base64")}` },
  });
  await page.route("**/api/live", (route) => route.fulfill({ status: 204 }));
  await page.route("**/long-img-*.jpg?*", (route) => route.fulfill({ path: TIMELINE_TEST_SCENE, contentType: "image/jpeg" }));
  await page.route("**/long.mp4?*", (route) => route.fulfill({ body: media, contentType: "video/mp4" }));
  await page.goto(url.href);
  const editorUrl = page.url();
  await page.getByRole("link", { name: "Media", exact: true }).click();
  assert.equal(page.url(), editorUrl, "Opening the media panel must keep the editor URL and Back destination.");
  const assistant = page.getByRole("region", { name: "AI Editing Assistant" });
  const apply = assistant.getByRole("button", { name: "Áp dụng" });
  await apply.waitFor();

  // The fixture has two shots, no edits, and an applicable night grade on shot-1.
  const blocked = new Promise((resolve) => { continueApply = resolve; });
  await page.route("**/studio/edit/*?*", async (route) => {
    if (route.request().method() === "POST" && route.request().postData()?.includes('"command":"apply"')) await blocked;
    await route.continue();
  });
  const decisionRequest = page.waitForRequest((request) => request.method() === "POST" && request.postData()?.includes('"command":"apply"'));
  await apply.click();
  await decisionRequest;
  await page.getByRole("button", { name: /Cảnh shot-2, / }).click();
  await page.getByRole("combobox", { name: "Màu" }).selectOption("fire");
  continueApply();
  await assistant.getByText("Đã thêm vào nháp timeline.", { exact: true }).waitFor();
  const save = page.waitForResponse((response) =>
    response.request().method() === "POST" && response.request().postData()?.includes("setGrade"));
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await (await save).finished();
  const [row] = await db`select value->'ops' as ops from app_settings where key = ${`edl_draft:${videoId}`}`;
  assert.deepEqual(row?.ops, [
    { type: "setGrade", shotId: "shot-1", grade: "night" },
    { type: "setGrade", shotId: "shot-2", grade: "fire" },
  ], "Saving a local edit must preserve the assistant operation committed while it was being edited.");
  console.log("PASS delayed Apply, concurrent local edit and Save retained both operations in PostgreSQL.");

  for (const width of [1024, 1152, 1279, 1440]) {
    await page.setViewportSize({ width, height: 940 });
    await page.goto("about:blank");
    await page.goto(url.href);
    await page.getByRole("heading", { name: "Timeline", exact: true }).waitFor();
    await page.getByRole("list", { name: "Cảnh thuộc bản xuất" }).waitFor();
    const geometry = await page.evaluate(() => {
      const rect = (id) => document.getElementById(id).getBoundingClientRect();
      const preview = document.querySelector('section[aria-label="Xem bản xuất"]').getBoundingClientRect();
      return {
        scroll: window.scrollY,
        ordered: rect("editor-media").left < preview.left && preview.left < rect("editor-properties").left,
        timelineTop: rect("editor-timeline").top,
        playheadBottom: document.querySelector('input[aria-label="Vị trí phát trên timeline"]').getBoundingClientRect().bottom,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    assert.equal(geometry.scroll, 0);
    assert(geometry.ordered && !geometry.overflow && geometry.playheadBottom <= 940, JSON.stringify({ width, ...geometry }));
    await page.getByRole("link", { name: "Đến timeline phụ đề" }).focus();
    const workspaceUrl = page.url();
    await page.keyboard.press("Enter");
    assert.equal(page.url(), workspaceUrl, "Switching tools should preserve the workspace navigation entry");
    assert.equal(await page.evaluate(() => document.activeElement.id), "editor-timeline");
    await page.keyboard.press("Tab");
    assert(await page.getByRole("combobox", { name: "Thu phóng" }).evaluate((el) => document.activeElement === el));
    console.log(JSON.stringify({ width, ...geometry, keyboard: "jump and Tab to zoom" }));
  }
} finally {
  continueApply?.();
  await browser.close();
  await db.end();
}
