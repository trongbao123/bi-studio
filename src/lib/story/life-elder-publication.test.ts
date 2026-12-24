import { drizzle } from "drizzle-orm/postgres-js";
import { describe, expect, it } from "vitest";
import { videos } from "@/db/schema";
import { elderManualPublication, elderPublicationHeld } from "./life-elder-publication";

const database = drizzle.mock();

/** Drizzle bỏ tên bảng của cột khi select một bảng; trong truy vấn con thì `"id"` trần trỏ nhầm sang bảng của truy vấn con. */
const BARE_COLUMN = /[=(]\s*"(?:id|chapter_id|meta)"/;

describe("điều kiện giữ đăng khi select riêng bảng videos", () => {
  it.each([["đang giữ", elderPublicationHeld], ["cần đăng tay", elderManualPublication]])("%s: luôn so với đúng video đang xét, không so với chính dòng của truy vấn con", (_name, condition) => {
    const { sql } = database.select({ condition }).from(videos).toSQL();

    expect(sql).not.toMatch(BARE_COLUMN);
    expect(sql).toContain('"videos".chapter_id');
  });
});
