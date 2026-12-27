import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";
import { LEAN_PROGRESS_SQL } from "./lean-progress.constant";

it("AC-16 [YC-1] tiến độ gọn giữ sections và narrationSeconds", () => {
  const { sql } = new PgDialect().sqlToQuery(LEAN_PROGRESS_SQL);

  expect(sql).toContain("'sections'");
  expect(sql).toContain("'narrationSeconds'");
  expect(sql).toContain('"videos"."progress"');
});
