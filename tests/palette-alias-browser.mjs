// Run against the local authenticated app to check aliases that share a navigation destination.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = new URL(process.env.PALETTE_TEST_URL);
assert(["localhost", "127.0.0.1"].includes(url.hostname), "Use a local workspace.");
const browser = await chromium.launch({ executablePath: process.env.PALETTE_TEST_CHROME });
try {
  const page = await browser.newPage({
    extraHTTPHeaders: { Authorization: `Basic ${Buffer.from(process.env.PALETTE_TEST_AUTH).toString("base64")}` },
  });
  await page.goto(url.href);
  await page.getByRole("button", { name: /Tìm nhanh/ }).first().click();
  const input = page.getByRole("combobox");
  await input.fill("Dự án phim");
  const alias = page.getByRole("option", { name: "Dự án phim", exact: true });
  await page.getByRole("option", { name: /Tìm video.*Dự án phim/ }).waitFor();
  assert.equal(await alias.count(), 1, "The Studio alias must remain searchable alongside the global Truyện destination.");
  await input.press("Enter");
  await page.waitForURL(new URL("/series", url).href);
} finally {
  await browser.close();
}
