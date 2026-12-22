import { describe, expect, it } from "vitest";
import { parseBackfillArgs } from "./backfill-args";

describe("parseBackfillArgs", () => {
  it("mặc định chạy thử, không ghi lên prod", () => {
    expect(parseBackfillArgs([])).toEqual({ dryRun: true });
  });

  it("--dry-run giữ chạy thử; chỉ --apply mới ghi thật", () => {
    expect(parseBackfillArgs(["--dry-run"])).toEqual({ dryRun: true });
    expect(parseBackfillArgs(["--apply"])).toEqual({ dryRun: false });
  });

  it("cả hai cờ cùng lúc thì an toàn: chạy thử", () => {
    expect(parseBackfillArgs(["--apply", "--dry-run"])).toEqual({ dryRun: true });
  });
});
