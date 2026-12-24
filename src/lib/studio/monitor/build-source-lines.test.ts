import { describe, expect, it } from "vitest";
import type { LimitRow } from "@/lib/limits";
import { buildSourceLines } from "./build-source-lines";

const NOW = new Date("2026-12-23T10:00:00Z");

const row = ({ id, percent, used, total }: { id: string; percent: number; used: number | null; total: number | null }): LimitRow => ({
  id, name: id, brand: "gemini", source: "measured", note: null, asOf: null,
  windows: [{ label: "Hôm nay", used, total, percent, unit: "lượt", resetsAt: "2026-12-24T08:00:00Z" }],
});

const lineOf = ({ id, limits = [], cli = {} }: { id: string; limits?: LimitRow[]; cli?: Parameters<typeof buildSourceLines>[0]["cli"] }) =>
  buildSourceLines({ limits, cli, now: NOW }).find((line) => line.id === id);

describe("một dòng cho mỗi nguồn AI", () => {
  it("còn lượt thì ghi số còn và giờ làm mới", () => {
    const line = lineOf({ id: "voice", limits: [row({ id: "voice", percent: 0, used: 0, total: 10 })] });

    expect(line).toMatchObject({ isUsable: true, state: "Còn 10 lượt", hint: "Làm mới khoảng 15:00 mai." });
  });

  it("hết lượt và gọi lỗi không ghi là dùng được, và nói Studio tự đổi AI", () => {
    const spent = lineOf({ id: "voice", limits: [row({ id: "voice", percent: 100, used: 10, total: 10 })] });
    const failed = lineOf({ id: "claude-plan", cli: { "claude-cli": { ok: false, error: "disabled", at: "" } } });

    expect(spent).toMatchObject({ isUsable: false, state: "Hết lượt" });
    expect(failed).toMatchObject({ isUsable: false, state: "Không gọi được" });
    expect(failed?.hint).toContain("Studio tự dùng AI kế tiếp");
  });

  it("chưa có số thì nói chưa đo, không ghi số 0", () => {
    expect(lineOf({ id: "youtube" })).toMatchObject({ state: "Chưa đo" });
  });
});
