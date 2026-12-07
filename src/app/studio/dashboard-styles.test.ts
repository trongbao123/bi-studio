import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("uses the shared PageHeader and shared status badge tones instead of a page-only stylesheet", () => {
  const page = readFileSync("src/app/studio/page.tsx", "utf8");
  expect(page).not.toContain("dashboard.css");
  expect(page).toContain('from "@/components/page-header"');
  expect(page).toContain("TONE_RUN");
});
