import { describe, expect, it } from "vitest";
import { groupSeriesByChannel } from "./series-groups";

describe("groupSeriesByChannel", () => {
  it("gom truyện theo kênh, giữ thứ tự xuất hiện đầu tiên của kênh và thứ tự truyện trong kênh", () => {
    const groups = groupSeriesByChannel([
      { id: 1, channel: "lich-su" },
      { id: 2, channel: "chuyen-doi" },
      { id: 3, channel: "lich-su" },
    ]);
    expect(groups.map((g) => g.channel)).toEqual(["lich-su", "chuyen-doi"]);
    expect(groups[0].items.map((s) => s.id)).toEqual([1, 3]);
  });

  it("danh sách rỗng cho ra nhóm rỗng", () => {
    expect(groupSeriesByChannel([])).toEqual([]);
  });
});
