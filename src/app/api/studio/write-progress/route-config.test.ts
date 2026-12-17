import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** Tệp cấu hình Next.js bật cacheComponents. */
const NEXT_CONFIG = readFileSync("next.config.ts", "utf8");

/** Mã nguồn route tiến độ viết. */
const ROUTE_SOURCE = readFileSync("src/app/api/studio/write-progress/route.ts", "utf8");

it("RCA F1: cacheComponents bật thì route không được export `dynamic` (build Turbopack từ chối)", () => {
  expect(NEXT_CONFIG).toMatch(/cacheComponents:\s*true/);
  expect(ROUTE_SOURCE).not.toMatch(/export const dynamic\b/);
});
