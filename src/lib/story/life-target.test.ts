import { beforeEach, describe, expect, it, vi } from "vitest";
import { LIFE_LEGACY_TARGET_WORDS, LIFE_TARGET_WORDS } from "./life";
import { readLifeTarget, startLifeTarget } from "./life-target";

const mocks = vi.hoisted(() => ({ select: vi.fn<() => Promise<{ value: number }[]>>(), upsert: vi.fn<(row: unknown) => Promise<void>>() }));

vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: mocks.select }) }),
    insert: () => ({ values: (row: unknown) => ({ onConflictDoUpdate: () => mocks.upsert(row) }) }),
  }),
}));

beforeEach(() => vi.resetAllMocks());

describe("AC-5 mục tiêu số từ theo truyện", () => {
  it("truyện mới 17.000, truyện cũ 25.000", () => {
    expect(LIFE_TARGET_WORDS).toBe(17000);
    expect(LIFE_LEGACY_TARGET_WORDS).toBe(25000);
  });

  it("bắt đầu viết thì ghi mục tiêu mới theo chương", async () => {
    await expect(startLifeTarget(58)).resolves.toBe(17000);

    expect(mocks.upsert).toHaveBeenCalledWith({ key: "lifeTargetWords:58", value: 17000 });
  });

  it.each([
    { rows: [{ value: 17000 }], hasStarted: true, expected: 17000 },
    { rows: [], hasStarted: true, expected: 25000 },
    { rows: [], hasStarted: false, expected: 17000 },
  ])("đã lưu $rows, đã bắt đầu $hasStarted → $expected", async ({ rows, hasStarted, expected }) => {
    mocks.select.mockResolvedValue(rows);

    await expect(readLifeTarget({ chapterId: 40, hasStarted })).resolves.toBe(expected);
  });
});
