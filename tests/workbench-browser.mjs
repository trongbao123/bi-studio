/**
 * Kiểm xưởng phim `/videos/<id>` trên trình duyệt thật: redirect 308, bố cục không cuộn, bấm chọn ≤200 ms,
 * kim lệch media ≤0,25 s sau 3 s phát, đúng một nút chính sau 3 lần làm mới.
 *
 * Biến môi trường: WORKBENCH_TEST_URL (http://localhost:<cổng>/videos/<id>), ADMIN_USER, ADMIN_PASSWORD,
 * WORKBENCH_TEST_CHROME (đường dẫn Chrome), WORKBENCH_TEST_MEDIA (mp4 thay cho long.mp4 khi máy không tải được bản thật),
 * WORKBENCH_TEST_SCREENSHOTS (thư mục ảnh). Chỉ chạy với máy chủ trên localhost.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const env = process.env;
const url = new URL(env.WORKBENCH_TEST_URL ?? "");
assert(["localhost", "127.0.0.1"].includes(url.hostname), "Chỉ chạy với máy chủ trên máy này.");
const videoId = Number(url.pathname.match(/^\/videos\/(\d+)$/)?.[1]);
assert(Number.isSafeInteger(videoId) && videoId > 0, "Cần URL /videos/<id>.");
const authorization = `Basic ${Buffer.from([env.ADMIN_USER, env.ADMIN_PASSWORD].join(":")).toString("base64")}`;
const CLICK_BUDGET_MS = 200;
const NEEDLE_DRIFT_SECONDS = 0.25;
const PLAY_MS = 3000;
const REFRESH_ROUNDS = 3;
const results = [];

/** Ghi một kết quả kiểm và in ngay. */
function record(name, detail) {
  results.push({ name, detail });
  console.log(`OK  ${name}: ${detail}`);
}

const profile = mkdtempSync(path.join(tmpdir(), "wb-browser-"));
const context = await chromium.launchPersistentContext(profile, { executablePath: env.WORKBENCH_TEST_CHROME, headless: true, viewport: { width: 1680, height: 900 } });
try {
  const page = await context.newPage();
  await page.route(url.origin + "/**", (route) => route.continue({ headers: { ...route.request().headers(), authorization } }));
  if (env.WORKBENCH_TEST_MEDIA) await page.route("**/long.mp4?*", (route) => route.fulfill({ path: env.WORKBENCH_TEST_MEDIA, contentType: "video/mp4" }));

  const edit = await context.request.get(`${url.origin}/videos/${videoId}/edit?seg=3&cue=40&shot=a`, { maxRedirects: 0, headers: { authorization } });
  assert.equal(edit.status(), 308);
  assert.equal(edit.headers().location, `/videos/${videoId}?seg=3&cue=40&shot=a`);
  record("AC-2 redirect", `308 -> ${edit.headers().location}`);

  for (const height of [900, 860]) {
    await page.setViewportSize({ width: 1680, height });
    await page.goto(`${url.origin}/videos/${videoId}?seg=3`, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForSelector(".wb-root .wb-lane-scene [data-seg]", { timeout: 60000 });
    const layout = await page.evaluate(() => {
      const box = (selector) => { const node = document.querySelector(selector); const rect = node?.getBoundingClientRect(); return rect ? { w: rect.width, h: rect.height, bottom: rect.bottom } : null; };
      return { scrollHeight: document.scrollingElement.scrollHeight, innerHeight, left: box(".wb-left"), stage: box(".wb-center"), right: box(".wb-right"), timeline: box(".wb-tl"), lanes: document.querySelectorAll(".wb-lane").length, selected: document.querySelector('.wb-th[aria-pressed="true"]')?.dataset.thumb };
    });
    assert(layout.scrollHeight <= layout.innerHeight, `trang cuộn dọc ở ${height}: ${JSON.stringify(layout)}`);
    for (const region of ["left", "stage", "right", "timeline"]) assert(layout[region] && layout[region].h > 100 && layout[region].bottom <= height + 1, `vùng ${region} bị che ở ${height}`);
    assert.equal(layout.lanes, 4);
    assert.equal(layout.selected, "3");
    record(`AC-8/44 bố cục 1680x${height}`, `không cuộn, 4 vùng + 4 làn, đoạn 3 chọn sẵn từ URL`);
  }

  await page.setViewportSize({ width: 1680, height: 900 });
  const resourceText = await page.locator(".wb-left").innerText();
  const cueCount = Number(resourceText.match(/([\d.]+) câu/)?.[1].replaceAll(".", ""));
  assert(cueCount >= 1000, `cần fixture ≥1.000 câu, có ${cueCount}`);

  const timings = [];
  for (const position of [6, 9, 12, 15, 18]) {
    const targetCue = await page.locator(".wb-lane-voice [data-cue]").nth(position).getAttribute("data-cue");
    timings.push(await page.evaluate((cue) => new Promise((resolve, reject) => {
      const started = performance.now();
      const isSelected = () => new URL(location.href).searchParams.get("cue") === cue && document.querySelector(`.wb-lane-voice [data-cue="${cue}"][aria-pressed="true"]`);
      const observer = new MutationObserver(() => { if (isSelected()) { observer.disconnect(); requestAnimationFrame(() => resolve(performance.now() - started)); } });
      observer.observe(document.body, { subtree: true, attributes: true, childList: true });
      document.querySelector(`.wb-lane-voice [data-cue="${cue}"]`).click();
      setTimeout(() => { observer.disconnect(); reject(new Error("không thấy câu được chọn trong 5 s")); }, 5000);
    }), targetCue));
  }
  const sorted = [...timings].sort((left, right) => left - right);
  const median = sorted[Math.floor(sorted.length / 2)];
  assert(median <= CLICK_BUDGET_MS, `bấm chọn: trung vị ${Math.round(median)} ms (${timings.map(Math.round).join(", ")})`);
  record("AC-43 bấm chọn", `trung vị ${Math.round(median)} ms (${timings.map(Math.round).join(", ")}) từ click tới khung hình có khối chọn, ${cueCount} câu (≤${CLICK_BUDGET_MS})`);

  const scale = Number((await page.locator(".wb-zoom output").innerText()).match(/\d+/)[0]);
  await page.evaluate(() => { const video = document.querySelector("video.wb-video"); if (video) video.muted = true; });
  await page.locator('.wb-ctl button[aria-label="Phát"]').click();
  await page.waitForTimeout(PLAY_MS);
  const probe = await page.evaluate(() => {
    const video = document.querySelector("video.wb-video");
    const match = /translateX\(([\d.]+)px\)/.exec(document.querySelector(".wb-ph").style.transform);
    return { media: video.currentTime, needlePx: match ? Number(match[1]) : NaN, paused: video.paused };
  });
  assert(!probe.paused, "media không phát");
  const drift = Math.abs(probe.needlePx / scale - probe.media);
  assert(drift <= NEEDLE_DRIFT_SECONDS, `kim lệch ${drift.toFixed(3)} s`);
  record("AC-14 phát 3 s", `media ${probe.media.toFixed(2)} s, kim lệch ${drift.toFixed(3)} s (≤${NEEDLE_DRIFT_SECONDS})`);
  await page.locator('.wb-ctl button[aria-label="Dừng"]').click();

  for (let round = 1; round <= REFRESH_ROUNDS; round += 1) {
    await page.evaluate(() => window.next.router.refresh());
    await page.waitForTimeout(2500);
    const primary = await page.locator("[data-wb-primary]").count();
    assert.equal(primary, 1, `sau lần làm mới ${round} có ${primary} nút chính`);
  }
  record("edge 10 làm mới 3 lần", "vẫn đúng 1 nút chính");

  if (env.WORKBENCH_TEST_SCREENSHOTS) {
    mkdirSync(env.WORKBENCH_TEST_SCREENSHOTS, { recursive: true });
    await page.screenshot({ path: path.join(env.WORKBENCH_TEST_SCREENSHOTS, "workbench-1680x900.png"), animations: "disabled", style: "nextjs-portal { display: none !important; }" });
  }
} finally {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}
console.log(`PASS ${results.length} nhóm kiểm`);
