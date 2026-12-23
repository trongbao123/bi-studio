import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const REACH = readFileSync(new URL("../../../reach-checks/reach-16.mts", import.meta.url), "utf8");

it("REACH-16 đếm đúng điều kiện mở trình sửa: không còn lượt viết lại hay quyền viết lại còn hạn", () => {
  expect(REACH).toContain("not exists (select 1 from life_elder_rewrites");
  expect(REACH).toContain("'ownerRewriteClaim:' || c.id::text");
  expect(REACH).toContain("OWNER_REWRITE_LEASE_MINUTES");
});
