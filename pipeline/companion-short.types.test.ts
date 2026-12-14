import type { SQL } from "drizzle-orm";
import { expect, expectTypeOf, it } from "vitest";
import { resumableCompanion } from "./companion-short";

/** Bộ lọc cron Short phải là SQL xác định (không `| undefined`) — tsc khoá kiểu, vitest khoá giá trị. */
it("resumableCompanion là SQL xác định", () => {
  expectTypeOf(resumableCompanion).toEqualTypeOf<SQL<unknown>>();
  expect(resumableCompanion).toBeDefined();
});
