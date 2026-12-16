import { beforeEach, expect, it, vi } from "vitest";
import { setSeriesAutoPausedAction } from "./pause-actions";

const mocks = vi.hoisted(() => ({ authorized: vi.fn(), set: vi.fn(), returning: vi.fn() }));
vi.mock("@/lib/studio-auth", () => ({ isStudioAuthorized: mocks.authorized }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({ update: () => ({ set: (values: unknown) => {
  mocks.set(values);
  return { where: () => ({ returning: mocks.returning }) };
} }) }) }));
beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorized.mockResolvedValue(true);
  mocks.returning.mockResolvedValue([{ id: 7 }]);
});
it("AC-pause requires authentication", async () => {
  mocks.authorized.mockResolvedValue(false);
  expect(await setSeriesAutoPausedAction({ seriesId: 7, paused: true })).toMatchObject({ ok: false });
  expect(mocks.set).not.toHaveBeenCalled();
});
it("AC-pause rejects malformed desired states", async () => {
  expect(await setSeriesAutoPausedAction({ seriesId: 7, paused: "true" })).toMatchObject({ ok: false });
  expect(mocks.set).not.toHaveBeenCalled();
});
it("AC-pause sets and resumes autopilot idempotently", async () => {
  await setSeriesAutoPausedAction({ seriesId: 7, paused: true });
  await setSeriesAutoPausedAction({ seriesId: 7, paused: true });
  await setSeriesAutoPausedAction({ seriesId: 7, paused: false });
  expect(mocks.set.mock.calls).toEqual([[{ autopilot: false }], [{ autopilot: false }], [{ autopilot: true }]]);
});
it("AC-pause hides persistence details", async () => {
  mocks.returning.mockRejectedValue(new Error("private connection"));
  expect(await setSeriesAutoPausedAction({ seriesId: 7, paused: true })).toEqual({ ok: false, message: "Không lưu được trạng thái tự viết." });
});
