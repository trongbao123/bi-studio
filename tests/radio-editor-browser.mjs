/** Chạy trên fixture RADIO cục bộ có timeline gắn asset và tối thiểu một nghìn câu. */
import assert from "node:assert/strict";
import { access, mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";
import postgres from "postgres";

const env = process.env;
const url = new URL(env.RADIO_EDITOR_TEST_URL);
const database = new URL(env.RADIO_EDITOR_TEST_DATABASE_URL);
const local = new Set(["localhost", "127.0.0.1", "[::1]"]);
assert(local.has(url.hostname) && local.has(database.hostname), "Chỉ dùng video và cơ sở dữ liệu thử nghiệm trên máy.");
const videoId = Number(url.pathname.match(/^\/videos\/(\d+)\/edit$/)?.[1]);
assert(Number.isSafeInteger(videoId) && videoId > 0, "Cần URL /videos/<id>/edit.");
const db = postgres(database.href, { max: 1 });
const browser = await chromium.launch({ executablePath: env.RADIO_EDITOR_TEST_CHROME });
const screenshotDir = env.RADIO_EDITOR_TEST_SCREENSHOTS;
const auth = env.RADIO_EDITOR_TEST_AUTH ?? [env.ADMIN_USER, env.ADMIN_PASSWORD].join(":");
const authorization = `Basic ${Buffer.from(auth).toString("base64")}`;

/** Chỉ gắn Basic Auth vào origin của Studio, kể cả khi trang tải poster từ một CDN. */
async function openPage(mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1504, height: 940 };
  const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile });
  await page.route(url.origin + "/**", (route) => route.continue({ headers: { ...route.request().headers(), authorization } }));
  await page.route("**/api/live", (route) => route.fulfill({ status: 204 }));
  if (env.RADIO_EDITOR_TEST_MEDIA) {
    await page.route("**/long.mp4?*", (route) => route.fulfill({ path: env.RADIO_EDITOR_TEST_MEDIA, contentType: "video/mp4" }));
  }
  if (env.RADIO_EDITOR_TEST_POSTERS) {
    await page.route("https://cdn.pixabay.com/**/*.jpg", async route => {
      const poster = path.join(env.RADIO_EDITOR_TEST_POSTERS, path.basename(new URL(route.request().url()).pathname));
      const exists = await access(poster).then(() => true, () => false);
      if (exists) return route.fulfill({ path: poster, contentType: "image/jpeg" });
      return route.continue();
    });
  }
  await page.goto(url.href);
  await page.getByRole("heading", { name: "Các đoạn", exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll("[data-cue]").length > 0);
  const geometry = await page.evaluate(() => ({ viewport: innerWidth, content: document.documentElement.scrollWidth }));
  assert(geometry.content <= viewport.width + 1 && geometry.viewport === viewport.width, JSON.stringify(geometry));
  return page;
}

/** Ảnh thực từ DOM hiện tại; bỏ nhãn devtools chỉ được Next chèn trong dev server. */
async function screenshot(page, mobile) {
  if (!screenshotDir) return;
  await mkdir(screenshotDir, { recursive: true });
  await page.locator(".ve-card img").first().evaluate(image => image.decode());
  await page.evaluate(() => document.fonts.ready);
  const name = mobile ? "editor-mobile.png" : "editor-desktop.png";
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: mobile, animations: "disabled",
    style: "nextjs-portal { display: none !important; }" });
}

try {
  const [fixture] = await db`select assets->>'long.mp4' as asset,
    meta->'radioTimeline'->>'assetId' as bound, jsonb_array_length(meta->'exportCaptions'->'cues') as cues
    from videos where id=${videoId} and visual_format='RADIO'`;
  assert(fixture?.asset && fixture.asset === fixture.bound && fixture.cues >= 1000, "Cần video fixture cục bộ có mốc khớp asset.");
  const mobile = await openPage(true);
  await mobile.waitForFunction(() => [...document.querySelectorAll("[data-cue]")].every(button => {
    const { width, height } = button.getBoundingClientRect();
    return width >= 32 && height >= 32;
  }));
  console.log("PASS các nút câu trong viewport 390px có cả hai chiều từ 32px.");
  await screenshot(mobile, true);
  await mobile.close();

  const desktop = await openPage(false);
  const source = await desktop.locator(".ve-stage video").getAttribute("src");
  assert(new URL(source, url).searchParams.get("v") === fixture.asset, "Trang và DB thử phải dùng cùng asset.");
  await screenshot(desktop, false);
  const rendered = await desktop.locator("[data-cue]").count();
  assert(rendered < fixture.cues / 2, `DOM chứa ${rendered}/${fixture.cues} câu`);
  await desktop.locator(".ve-scroll").evaluate(el => { el.scrollLeft = el.scrollWidth / 2; });
  await desktop.waitForFunction(() => Number(document.querySelector("[data-cue]")?.dataset.cue) > 0);
  const target = desktop.locator("[data-cue]").nth(2);
  const cue = await target.getAttribute("data-cue");
  await target.click();
  await desktop.waitForURL(current => current.searchParams.has("seg") && current.searchParams.get("cue") === cue);
  console.log(`PASS chọn câu ${cue} từ cửa sổ gồm ${rendered}/${fixture.cues} câu`);

  await desktop.goto(url.href);
  const historyButton = desktop.getByRole("button", { name: "Lịch sử", exact: true });
  await historyButton.click();
  await desktop.getByRole("button", { name: "Hoàn tác lần cuối", exact: true }).waitFor();
  await historyButton.click();
  const field = desktop.getByRole("textbox");
  const original = await field.inputValue();
  const edited = original + " (kiểm tra cục bộ)";
  await field.fill(edited);
  assert.equal(await field.inputValue(), edited);
  await desktop.getByRole("button", { name: "Lưu câu", exact: true }).click();
  await desktop.waitForFunction(text => document.querySelector(".ve-card .ve-line")?.textContent === text, edited);
  await desktop.getByRole("button", { name: "Lịch sử", exact: true }).click();
  await desktop.getByRole("button", { name: "Hoàn tác lần cuối", exact: true }).click();
  await desktop.waitForFunction(text => document.querySelector(".ve-card .ve-line")?.textContent === text, original);
  const [last, previous] = await db`select revision, undo_revision, change->>'text' as text
    from radio_edit_history where video_id=${videoId} order by revision desc limit 2`;
  assert.equal(last.undo_revision, previous.revision);
  assert.equal(previous.text, edited);
  console.log("PASS lưu và hoàn tác qua server action; desktop và mobile không tràn ngang.");
} finally {
  await browser.close();
  await db.end();
}
