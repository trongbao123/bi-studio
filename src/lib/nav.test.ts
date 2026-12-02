import { expect, it } from "vitest";
import { crumbsOf } from "./nav";

it.each([
  ["/studio/inbox", ["Đoàn phim", "Hộp thư điều hành"]],
  ["/studio/edit", ["Đoàn phim", "Xưởng dựng phim"]],
  ["/studio/edit/81", ["Đoàn phim", "Xưởng dựng phim", "#81"]],
  ["/studio/pipeline/14", ["Đoàn phim", "Ma trận phân cảnh", "#14"]],
  ["/studio/gpu", ["Đoàn phim", "Hạ tầng"]],
  ["/studio/monitor", ["Đoàn phim", "Live Monitor"]],
])("names the open workspace at %s", (path, expected) => {
  expect(crumbsOf(path as string)).toEqual(expected);
});
