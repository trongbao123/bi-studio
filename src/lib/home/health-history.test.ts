import { describe, expect, it } from "vitest";
import { DAY_MS, NOW } from "./__tests__/fixtures";
import { appendHealthHistory, pickPreviousHealth, type HealthHistory, type HealthPoint } from "./health-history";

const point = (daysAgo: number, ctr: number | null, min2: number | null): HealthPoint => ({ at: NOW.getTime() - daysAgo * DAY_MS, ctr, min2 });

describe("pickPreviousHealth", () => {
  it("AC-5: lấy điểm gần mốc 7 ngày trước nhất trong khoảng 5–9 ngày", () => {
    const history: HealthHistory = { all: [point(10, 1, 1), point(8, 3, 30), point(6.9, 4, 40), point(2, 5, 50)] };

    expect(pickPreviousHealth(history, "all", NOW.getTime())).toEqual({ ctr: 4, min2: 40 });
  });

  it("AC-5: không có điểm nào trong khoảng thì null (ẩn delta)", () => {
    const history: HealthHistory = { all: [point(2, 5, 50), point(12, 1, 1)] };

    expect(pickPreviousHealth(history, "all", NOW.getTime())).toBeNull();
    expect(pickPreviousHealth({}, "all", NOW.getTime())).toBeNull();
  });
});

describe("appendHealthHistory", () => {
  it("AC-22: thêm điểm mới vào cuối mỗi khoá, giữ tối đa 60 điểm mới nhất", () => {
    const old = Array.from({ length: 60 }, (_, index) => point(100 - index, index, index));
    const next = appendHealthHistory({ all: old }, { all: { ctr: 9, min2: 9 } }, NOW.getTime());

    expect(next.all).toHaveLength(60);
    expect(next.all.at(-1)).toEqual({ at: NOW.getTime(), ctr: 9, min2: 9 });
    expect(next.all[0]).toEqual(old[1]);
  });

  it("AC-22: chạy hai lần trong cùng một ngày VN thì ghi đè điểm của ngày đó, không nhân đôi", () => {
    const first = appendHealthHistory({}, { all: { ctr: 3, min2: 30 } }, NOW.getTime());
    const second = appendHealthHistory(first, { all: { ctr: 4, min2: 40 } }, NOW.getTime() + 60_000);

    expect(second.all).toHaveLength(1);
    expect(second.all[0]).toMatchObject({ ctr: 4, min2: 40 });
  });

  it("AC-22: khoá không có số đo mới được giữ nguyên, dữ liệu rác trong lịch sử bị bỏ", () => {
    const history = { lich: [point(3, 1, 1)], hong: "x" } as unknown as HealthHistory;

    const next = appendHealthHistory(history, { all: { ctr: 3, min2: 30 } }, NOW.getTime());

    expect(next.lich).toHaveLength(1);
    expect(next.hong).toBeUndefined();
  });
});
