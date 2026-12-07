import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { written } = vi.hoisted(() => ({ written: [] as { progress?: { steps: Record<string, { tickAt?: string; log: unknown[] }> } }[] }));

vi.mock("@/db", () => ({
  db: () => ({ update: () => ({ set: (value: (typeof written)[number]) => { written.push(value); return { where: async () => {} }; } }) }),
}));

import { Tracker } from "./progress";

describe("Tracker.tick (VIEW-ENGINE case 27)", () => {
  beforeEach(() => {
    written.length = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-07T13:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("tick không chữ vẫn ghi mốc tickAt mới vào step nhưng KHÔNG thêm dòng log", async () => {
    const tracker = new Tracker(1);
    tracker.start("images", { long: 10 });
    vi.setSystemTime(new Date("2026-12-07T14:30:00Z"));
    tracker.tick("images", "long");
    await tracker.flush();
    const step = written.at(-1)!.progress!.steps.images!;
    expect(step.tickAt).toBe("2026-12-07T14:30:00.000Z");
    expect(step.log).toHaveLength(1); // chỉ dòng "Bắt đầu"
  });
});
