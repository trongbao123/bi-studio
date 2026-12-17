import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WriteProgressStatus } from "./enums/WriteProgressStatus.enum";
import { WriteProgressStep } from "./enums/WriteProgressStep.enum";
import { createWriteProgressReporter, previewOf, type WriteProgress } from "./write-progress";

const saved: WriteProgress[] = [];
let clock = 1_000_000;

function reporter(save = async (record: WriteProgress) => void saved.push(record)) {
  return createWriteProgressReporter({ save, now: () => clock, command: () => "lifenew:1", runUrl: () => "https://github.com/o/r/actions/runs/9" });
}

beforeEach(() => {
  saved.length = 0;
  clock = 1_000_000;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it("ghi lần đầu ngay và gắn lệnh, run, bước", async () => {
  await reporter().report(7, { step: WriteProgressStep.Writer, partIndex: 1, partTotal: 4, words: 120 });
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ chapterId: 7, command: "lifenew:1", runUrl: "https://github.com/o/r/actions/runs/9", status: WriteProgressStatus.Running, step: WriteProgressStep.Writer, partIndex: 1, partTotal: 4, words: 120 });
});

it("không ghi quá một lần mỗi 5 giây, hết chu kỳ ghi bản mới nhất", async () => {
  const r = reporter();
  await r.report(7, { step: WriteProgressStep.Writer });
  clock += 1_000;
  await r.report(7, { step: WriteProgressStep.Doctor, doctorScores: [80] });
  await r.report(7, { step: WriteProgressStep.Doctor, doctorScores: [80, 90] });
  expect(saved).toHaveLength(1);
  clock += 4_000;
  await vi.advanceTimersByTimeAsync(4_000);
  expect(saved).toHaveLength(2);
  expect(saved[1]).toMatchObject({ step: WriteProgressStep.Doctor, doctorScores: [80, 90] });
});

it("lỗi ghi DB bị nuốt, lượt viết không hỏng", async () => {
  const r = reporter(async () => { throw new Error("db chết"); });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await expect(r.report(7, { words: 5 })).resolves.toBeUndefined();
  await expect(r.settle(7, WriteProgressStatus.Failed, "x")).resolves.toBeUndefined();
});

it("settle ghi ngay trạng thái done dù chưa đủ chu kỳ và huỷ hẹn giờ", async () => {
  const r = reporter();
  await r.report(7, { step: WriteProgressStep.Writer });
  await r.report(7, { step: WriteProgressStep.Saving });
  await r.settle(7, WriteProgressStatus.Done);
  expect(saved).toHaveLength(2);
  expect(saved[1]).toMatchObject({ status: WriteProgressStatus.Done, step: WriteProgressStep.Saving, reason: null });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(saved).toHaveLength(2);
});

it("settle failed ghi lý do", async () => {
  const r = reporter();
  await r.report(7, { step: WriteProgressStep.Doctor });
  await r.settle(7, WriteProgressStatus.Failed, "Hết quota");
  expect(saved.at(-1)).toMatchObject({ status: WriteProgressStatus.Failed, reason: "Hết quota" });
});

it("settle chương chưa theo dõi thì không ghi gì", async () => {
  await reporter().settle(99, WriteProgressStatus.Done);
  expect(saved).toHaveLength(0);
});

it("previewOf lấy tối đa 120 từ cuối", () => {
  const text = Array.from({ length: 300 }, (_, i) => `t${i}`).join(" ");
  const words = previewOf(text).split(" ");
  expect(words).toHaveLength(120);
  expect(words[0]).toBe("t180");
  expect(previewOf("  ")).toBe("");
});

it("DOCTOR-PER-ACT D: ghi chi tiết hồi Doctor đang sửa và xoá khi settle", async () => {
  const r = reporter();
  await r.report(7, { step: WriteProgressStep.Doctor, detail: "Doctor vòng 1 – sửa hồi 3" });
  expect(saved[0]).toMatchObject({ detail: "Doctor vòng 1 – sửa hồi 3" });
  await r.settle(7, WriteProgressStatus.Done);
  expect(saved.at(-1)?.detail).toBeNull();
});
