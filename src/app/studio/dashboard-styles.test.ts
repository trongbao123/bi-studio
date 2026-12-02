import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("uses a global stylesheet for the dashboard under the configured Tailwind loader", () => {
  const page = readFileSync("src/app/studio/page.tsx", "utf8");
  expect(page).toContain('import "./dashboard.css"');
  const css = readFileSync("src/app/studio/dashboard.css", "utf8");
  expect(css).toContain(".studio-dashboard-production-table");
});
