// Run against the local authenticated app to check aliases that share a navigation destination.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = new URL(process.env.PALETTE_TEST_URL);
assert(["localhost", "127.0.0.1"].includes(url.hostname), "Use a local workspace.");
assert(!/^\/series\/?$/.test(url.pathname), "Start outside the destination so Enter must navigate.");
const credentials = process.env.PALETTE_TEST_AUTH ?? "";
const separator = credentials.indexOf(":");
assert(separator > 0, "Provide the local fixture username and password.");
const browser = await chromium.launch({ executablePath: process.env.PALETTE_TEST_CHROME });
try {
  const page = await browser.newPage({
    httpCredentials: { username: credentials.slice(0, separator), password: credentials.slice(separator + 1), origin: url.origin },
  });
  await page.goto(url.href);
  if (page.url().startsWith(new URL("/login?", url).href)) {
    const form = page.locator("form");
    const username = form.locator('[name="user"]');
    if (await username.count()) await username.fill(credentials.slice(0, separator));
    await form.locator('[name="password"]').fill(credentials.slice(separator + 1));
    await form.getByRole("button", { name: "Vào xưởng" }).click();
    await page.waitForURL(url.href);
  }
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
