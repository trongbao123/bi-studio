import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("uses the shared PageHeader and Studio Noir card/chip tokens instead of a page-only stylesheet", () => {
  const page = readFileSync("src/app/studio/page.tsx", "utf8");
  expect(page).not.toContain("dashboard.css");
  expect(page).toContain('from "@/components/page-header"');
  expect(page).toContain("chip-run");
});
