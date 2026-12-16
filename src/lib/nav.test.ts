import { expect, it } from "vitest";
import { crumbsOf, NAV } from "./nav";

it.each([
  ["/videos", ["Video"]],
  ["/studio/edit", ["Thư viện", "Xưởng phim"]],
  ["/videos/81/edit", ["Video", "Xưởng phim", "#81"]],
  ["/studio/edit/81", ["Video", "Dựng phim", "#81"]],
  ["/studio/pipeline/14", ["Video", "Ma trận phân cảnh", "#14"]],
  ["/studio/tasks", ["Hệ thống"]],
  ["/studio/monitor", ["Hệ thống", "Tình trạng"]],
  ["/studio/crew/director", ["Hệ thống", "Đoàn phim AI", "#director"]],
  ["/studio/workflow", ["Cài đặt", "Quy trình"]],
  ["/trends", ["Phân tích", "Xu hướng"]],
])("names the open workspace at %s", (path, expected) => {
  expect(crumbsOf(path as string)).toEqual(expected);
});

it.each([["scripts", "Kịch bản"], ["audio", "Âm thanh"], ["media", "Hình ảnh & Video"]])(
  "names the selected asset library %s",
  (kind, label) => expect(crumbsOf("/studio/assets", kind)).toEqual(["Thư viện", label]),
);

it("keeps one flat menu of 7 destinations", () => {
  expect(NAV.map((item) => item.href)).toEqual(["/", "/videos", "/series", "/studio/analytics", "/studio/edit", "/studio/monitor", "/settings/ai"]);
  expect(NAV.map((item) => item.label)).toEqual(["Tổng quan", "Video", "Truyện", "Phân tích", "Thư viện", "Hệ thống", "Cài đặt"]);
});
