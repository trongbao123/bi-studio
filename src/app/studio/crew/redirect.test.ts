import { describe, expect, it } from "vitest";
import { crewRedirectTarget } from "./redirect";

describe("crewRedirectTarget (AC-7)", () => {
  it("không tham số: về lưới Đội AI", () => {
    expect(crewRedirectTarget({})).toBe("/studio/ai/team");
  });
  it("?role= hợp lệ: sang hồ sơ vai (bỏ tab/run cũ)", () => {
    expect(crewRedirectTarget({ role: "image-artist", tab: "execution", run: "81" })).toBe("/studio/ai/team/image-artist");
  });
  it("?role= lạ: về lưới", () => {
    expect(crewRedirectTarget({ role: "khong-co" })).toBe("/studio/ai/team");
  });
  it("?video= và ?view=flow giữ hành vi cũ", () => {
    expect(crewRedirectTarget({ video: "12" })).toBe("/videos/12");
    expect(crewRedirectTarget({ view: "flow" })).toBe("/videos");
  });
});
