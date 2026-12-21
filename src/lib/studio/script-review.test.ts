import { expect, it } from "vitest";
import { LIFE_DOCTOR_RUBRIC } from "@/lib/story/life-doctor";
import { reviewScoreTone, scriptReviewFromJob } from "./script-review";

const breakdown = Object.fromEntries(LIFE_DOCTOR_RUBRIC.map(axis => [axis.id, axis.max]));
const output = { score: 69, issues: [], breakdown, disqualifiers: ["ket-bai-giang"] };
const row = { jobId: 3, chapterId: 1, number: 2, title: "Cánh cửa", channel: "doi", videoId: null, status: null, finishedAt: new Date(), model: "model", output };

it("AC-1 chỉ nhận bảng Doctor hợp lệ và giữ tổng đã chặn", () => {
  expect(scriptReviewFromJob({ ...row, output: { score: 90, issues: [] } })).toBeNull();
  expect(scriptReviewFromJob(row)).toMatchObject({ score: 69, axes: { length: 7 } });
});

it("AC-2 màu đổi đúng hai ngưỡng", () => {
  expect([69, 70, 79, 80].map(reviewScoreTone)).toEqual(["text-red-400", "text-amber-300", "text-amber-300", "text-emerald-400"]);
});

it("hiện điểm từng lượt bên cạnh điểm của bản giữ lại, kể cả khi lượt cuối thấp hơn", () => {
  expect(scriptReviewFromJob({ ...row, output: { ...output, score: 75, scoreHistory: [72, 75, 70] } }))
    .toMatchObject({ score: 75, scoreHistory: [72, 75, 70] });
  expect(scriptReviewFromJob(row)?.scoreHistory).toEqual([]);
});

it("tô màu thanh theo tỷ lệ điểm trên trần của trục", () => {
  expect([13, 14, 15, 16].map(points => reviewScoreTone({ points, max: 20 }))).toEqual([
    "text-red-400", "text-amber-300", "text-amber-300", "text-emerald-400",
  ]);
});

it("hiện cả 0 nhịp cạnh trục giữ chân và để trống cho lượt cũ", () => {
  const review = scriptReviewFromJob({ ...row, output: { ...output, turnCount: 0 } });
  expect(review?.axes.filter(axis => axis.turnCount !== undefined)).toMatchObject([{ label: "Khả năng giữ chân", turnCount: 0 }]);
  expect(scriptReviewFromJob(row)?.axes.every(axis => axis.turnCount === undefined)).toBe(true);
});

it("AC-8/H4 weakestAct lấy từ output Doctor đã lưu, chỉ nhận hồi 1-5", () => {
  const weakest = (value: unknown) => scriptReviewFromJob({ ...row, output: { ...output, weakestAct: value } })?.weakestAct;
  expect(weakest({ act: 3, startPara: 10, endPara: 20 })).toBe(3);
  expect(weakest({ act: 1 })).toBe(1);
  expect(weakest({ act: 5 })).toBe(5);
  expect(weakest(null)).toBeNull();
  expect(weakest(undefined)).toBeNull();
});

it("AC-8/H4 weakestAct thiếu, ngoài 1-5, không nguyên hoặc sai kiểu → null và không làm hỏng bản chấm", () => {
  const review = (value: unknown) => scriptReviewFromJob({ ...row, output: { ...output, weakestAct: value } });
  for (const bad of [{ act: 0 }, { act: 6 }, { act: 2.5 }, { act: -1 }, { act: "3" }, "3", 3, []]) {
    expect(review(bad)).toMatchObject({ score: 69, weakestAct: null });
  }
  expect(scriptReviewFromJob(row)?.weakestAct).toBeNull();
});
