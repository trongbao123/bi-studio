import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { EDITION_RENDER_MS } from "@/lib/football/constants/edition.constant";
import { footballSlot, latestFootballStart } from "@/lib/football/edition";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";

const MINUTE = 60_000;
const MINUTES_PER_DAY = 1440;
const MAX_GAP_MINUTES = 15;
const DATE = "2026-12-23";

let workflow = "";

const range = ({ field, max }: { field: string; max: number }): number[] => {
  const all = Array.from({ length: max }, (_, value) => value);

  return field.split(",").flatMap((part) => {
    const [span, step = "1"] = part.split("/");
    const [from, to = from] = span === "*" ? ["0", String(max - 1)] : span.split("-");

    return all.filter((value) => value >= Number(from) && value <= Number(to) && (value - Number(from)) % Number(step) === 0);
  });
};

const beats = () => {
  const crons = [...workflow.matchAll(/cron: "([^"]+)"/g)].map(([, cron]) => cron.split(" "));
  const minutes = crons.flatMap(([minute, hour]) => range({ field: hour, max: 24 }).flatMap((h) => range({ field: minute, max: 60 }).map((m) => h * 60 + m)));

  return [...new Set(minutes)].toSorted((left, right) => left - right);
};

const utcMinute = (instant: Date) => (instant.getTime() / MINUTE) % MINUTES_PER_DAY;

beforeAll(async () => {
  workflow = await readFile(".github/workflows/football.yml", "utf8");
});

describe("football.yml", () => {
  it.each([FootballEdition.MORNING, FootballEdition.EVENING])("cron khớp giờ khung %s: từ lúc mở tới hạn bắt đầu muộn nhất, không hở quá 15 phút", (edition) => {
    const slot = footballSlot({ date: DATE, edition });
    const opens = utcMinute(slot.startsAt);
    const sinceOpen = (minute: number) => (minute - opens + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const closes = sinceOpen(utcMinute(latestFootballStart({ slot, scripted: true })));
    const offsets = beats().map(sinceOpen).toSorted((left, right) => left - right);
    const inWindow = offsets.filter((offset) => offset <= closes);

    expect(inWindow[0]).toBe(0);
    expect(inWindow.at(-1)).toBe(closes);
    const gaps = inWindow.slice(1).map((offset, index) => offset - inWindow[index]);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(MAX_GAP_MINUTES);
  });

  it.each([FootballEdition.MORNING, FootballEdition.EVENING])("có nhịp dọn sau hạn dựng và hạn đăng của khung %s", (edition) => {
    const slot = footballSlot({ date: DATE, edition });
    for (const deadline of [slot.buildBy, slot.publishBy]) {
      const after = beats().map((beat) => (beat - utcMinute(deadline) + MINUTES_PER_DAY) % MINUTES_PER_DAY);

      expect(Math.min(...after)).toBeLessThanOrEqual(MAX_GAP_MINUTES);
    }
  });

  it("concurrency theo bộ, không huỷ job đang chạy, hạn job dài hơn hạn dựng", () => {
    expect(workflow).toMatch(/group: football-\$\{\{ matrix\.series_id \}\}/);
    expect(workflow).not.toMatch(/cancel-in-progress: true/);
    const timeouts = [...workflow.matchAll(/timeout-minutes: (\d+)/g)].map(([, value]) => Number(value));
    expect(Math.max(...timeouts) * MINUTE).toBeGreaterThan(EDITION_RENDER_MS);
  });

  it("nhịp không có việc thoát trước khi cài VieNeu, Chrome, ffmpeg", () => {
    const [check, produce] = workflow.split("\n  produce:\n");

    expect(check).toContain("football-due.ts");
    expect(check).not.toMatch(/setup-vieneu|setup-ffmpeg|playwright|claude-code/);
    expect(produce).toMatch(/needs: check/);
    expect(produce).toMatch(/if: needs\.check\.outputs\.series != '\[\]'/);
    for (const tool of ["setup-vieneu", "setup-ffmpeg", "playwright-core install chromium", "footballauto:"]) {
      expect(produce).toContain(tool);
    }
  });

  it("quyền tối thiểu: chỉ ghi nội dung (release)", () => {
    const permissions = /\npermissions:\n((?: {2}.+\n)+)/.exec(workflow)?.[1];

    expect(permissions?.trim()).toBe("contents: read");
    expect(workflow).toMatch(/ {4}permissions:\n {6}contents: write/);
    expect(workflow).not.toMatch(/actions: write/);
  });
});
