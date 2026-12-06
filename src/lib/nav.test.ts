import { expect, it } from "vitest";
import { crumbsOf } from "./nav";

it.each([
  ["/studio/inbox", ["Nâng cao", "Hộp thư điều hành"]],
  ["/studio/edit", ["Nâng cao", "Xưởng dựng phim"]],
  ["/studio/edit/81", ["Nâng cao", "Xưởng dựng phim", "#81"]],
  ["/studio/pipeline/14", ["Nâng cao", "Ma trận phân cảnh", "#14"]],
  ["/studio/gpu", ["Nâng cao", "Hạ tầng"]],
  ["/studio/monitor", ["Nâng cao", "Live Monitor"]],
])("names the open workspace at %s", (path, expected) => {
  expect(crumbsOf(path as string)).toEqual(expected);
});

it.each([["scripts", "Kịch bản"], ["audio", "Âm thanh"], ["media", "Hình ảnh & Video"]])(
  "names the selected asset library %s",
  (kind, label) => expect(crumbsOf("/studio/assets", kind)).toEqual(["Nâng cao", label]),
);

it("keeps one menu: NAV has exactly one entry per top-level destination, no duplicate labels or hrefs", async () => {
  const { NAV } = await import("./nav");
  expect(NAV.map((item) => item.href)).toEqual(["/", "/videos", "/series", "/studio/analytics", "/studio", "/settings/ai"]);
  const labels = NAV.map((item) => item.label);
  expect(new Set(labels).size).toBe(labels.length);
});
