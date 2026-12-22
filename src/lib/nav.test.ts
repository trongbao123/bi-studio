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
  ["/studio/ai/team/director", ["Hệ thống", "Đội AI", "#director"]],
  ["/studio/ai/trace", ["Hệ thống", "Theo dõi AI"]],
  ["/studio/workflow", ["Cài đặt", "Quy trình"]],
  ["/trends", ["Kênh", "Xu hướng"]],
  ["/stories", ["Truyện"]],
])("names the open workspace at %s", (path, expected) => {
  expect(crumbsOf(path as string)).toEqual(expected);
});

it.each([["scripts", "Kịch bản"], ["audio", "Âm thanh"], ["media", "Hình ảnh & Video"]])(
  "names the selected asset library %s",
  (kind, label) => expect(crumbsOf("/studio/assets", kind)).toEqual(["Thư viện", label]),
);

it("keeps one flat menu of 4 destinations", () => {
  expect(NAV.map((item) => item.href)).toEqual(["/", "/stories", "/studio/analytics", "/studio/monitor"]);
  expect(NAV.map((item) => item.label)).toEqual(["Hôm nay", "Truyện", "Kênh", "Hệ thống"]);
});
