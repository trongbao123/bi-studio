import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { HISTORY_GENRE } from "@/lib/story/history";
import { LIFE_GENRE } from "@/lib/story/life";
import { isRequeueable } from "./requeue-condition";

const NOW = new Date("2026-12-23T10:00:00Z");

const queryOf = (genre: string) => {
  const condition = isRequeueable({ now: NOW, genre }) ?? sql`false`;

  return new PgDialect().sqlToQuery(condition);
};

describe("được bấm dựng lại khi máy đã tắt", () => {
  it("không cướp bản gộp, lượt dựng tay cũ và mới, hay lượt đang hoàn tất metadata", () => {
    const { sql: text } = queryOf(LIFE_GENRE);

    expect(text).toContain("compilation");
    expect(text).toContain("manualEditLease");
    expect(text).toContain("historyFinishPending");
    expect(text).toContain("film-editor");
  });

  it("im 30 phút mới coi là tắt, video lịch sử thì 7 giờ, như pipeline", () => {
    expect(queryOf(LIFE_GENRE).params).toContain("2026-12-23T09:30:00.000Z");
    expect(queryOf(HISTORY_GENRE).params).toContain("2026-12-23T03:00:00.000Z");
  });
});
