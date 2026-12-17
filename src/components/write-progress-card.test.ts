import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { WriteProgressStatus } from "@/lib/story/enums/WriteProgressStatus.enum";
import { WriteProgressStep } from "@/lib/story/enums/WriteProgressStep.enum";
import type { WriteProgressView } from "@/lib/story/write-progress-query";
import { formatElapsed, WriteProgressCard } from "./write-progress-card";

const NOW = Date.parse("2026-12-17T10:10:05Z");
const base: WriteProgressView = {
  chapterId: 12, title: "Chiếc áo cũ", command: "lifenew:1", runUrl: "https://github.com/o/r/actions/runs/9",
  startedAt: "2026-12-17T10:07:00Z", step: WriteProgressStep.Writer, partIndex: 2, partTotal: 5,
  doctorScores: [], words: 1234, preview: "đoạn cuối của bản nháp", detail: null, updatedAt: "2026-12-17T10:10:00Z",
  status: WriteProgressStatus.Running, reason: null,
};
const render = (progress: WriteProgressView, showTitle = false) => renderToStaticMarkup(createElement(WriteProgressCard, { progress, now: NOW, showTitle }));

it("hiện bước, thanh Writer 2/5, số từ, thời gian chạy, xem trước và link run", () => {
  const html = render(base, true);
  expect(html).toContain("Đang viết");
  expect(html).toContain("phần 2/5");
  expect(html).toContain('aria-valuenow="40"');
  expect(html).toContain("1.234 từ");
  expect(html).toContain("3 phút 05 giây");
  expect(html).toContain("đoạn cuối của bản nháp");
  expect(html).toContain('href="https://github.com/o/r/actions/runs/9"');
  expect(html).toContain("Chiếc áo cũ");
});

it("hiện điểm Doctor từng vòng và không có thanh Writer ngoài bước Writer", () => {
  const html = render({ ...base, step: WriteProgressStep.Doctor, doctorScores: [82, 91.4] });
  expect(html).toContain("vòng 1: 82 · vòng 2: 91");
  expect(html).not.toContain("progressbar");
});

it("trạng thái failed hiện lý do, done hiện đã xong", () => {
  expect(render({ ...base, status: WriteProgressStatus.Failed, reason: "Hết quota" })).toContain("Hết quota");
  expect(render({ ...base, status: WriteProgressStatus.Done })).toContain("Đã viết xong");
});

it("lượt running quá 20 phút không cập nhật hiện là có thể đã dừng", () => {
  expect(render({ ...base, updatedAt: "2026-12-17T09:40:00Z" })).toContain("Có thể đã dừng");
});

it("không có run thì không có link GitHub", () => {
  expect(render({ ...base, runUrl: null })).not.toContain("Xem run trên GitHub");
  expect(formatElapsed("2026-12-17T10:10:00Z", NOW)).toBe("5 giây");
});
