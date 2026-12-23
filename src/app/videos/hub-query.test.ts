import { describe, expect, it } from "vitest";
import { HubKind } from "./enums/HubKind.enum";
import { HubTab } from "./enums/HubTab.enum";
import { hubHref, parseHubQuery } from "./hub-query";

describe("địa chỉ trang Video", () => {
  it("mặc định là tab Cần làm; địa chỉ cũ loc=review, failed, all vẫn đúng", () => {
    expect(parseHubQuery({}).tab).toBe(HubTab.Todo);
    expect(parseHubQuery({ loc: "review" }).tab).toBe(HubTab.Review);
    expect(parseHubQuery({ loc: "failed", v: "7" })).toMatchObject({ tab: HubTab.Failed, open: 7 });
    expect(parseHubQuery({ loc: "all" }).tab).toBe(HubTab.All);
    expect(parseHubQuery({ loc: "bậy", page: "-3", series: "x" })).toMatchObject({ tab: HubTab.Todo, page: 1, seriesId: null });
  });

  it("AC-9: đổi một phần giữ bộ lọc còn lại, về trang 1 và đóng khung", () => {
    const query = parseHubQuery({ loc: "published", kind: "episode", q: "mẹ", page: "3", v: "9" });
    const next = hubHref(query, { tab: HubTab.All });

    expect(next).toContain("loc=all");
    expect(next).toContain("kind=episode");
    expect(next).not.toContain("page=");
    expect(next).not.toContain("v=");
    expect(hubHref(parseHubQuery({}), {})).toBe("/videos");
    expect(hubHref(query, { open: 4, page: 3 })).toContain("page=3&v=4");
    expect(hubHref(parseHubQuery({}), { isExpanded: true, tab: HubTab.Ready, kind: HubKind.All })).toBe("/videos?loc=ready&cu=1");
  });
});
