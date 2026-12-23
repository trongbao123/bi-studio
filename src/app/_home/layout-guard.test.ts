import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const HOME_DIR = join(process.cwd(), "src/app/_home");
const readHome = (file: string) => readFileSync(join(HOME_DIR, file), "utf8");
const ruleOf = (css: string, selector: string) => {
  const start = css.indexOf(`${selector} {`);
  const end = css.indexOf("}", start);

  return start < 0 ? "" : css.slice(start, end);
};

describe("layout trang Hôm nay không gãy chữ", () => {
  const css = readHome("home.css");

  it("AC-8 [YC-2]: đầu thẻ cho chip và nút xuống hàng thay vì ép cắt tiêu đề", () => {
    expect(ruleOf(css, ".ui-card-head")).toContain("flex-wrap: wrap");
  });

  it("AC-8 [YC-2]: chip trạng thái nằm ngoài h2 của thẻ để không chiếm chỗ tiêu đề", () => {
    const frame = readHome("card-states.tsx");
    const heading = frame.slice(frame.indexOf("<h2>"), frame.indexOf("</h2>"));

    expect(heading).not.toContain("{action}");
  });

  it("AC-8 [YC-2]: dòng báo ngày trống dùng nhãn ngắn 'Chưa hẹn video' và cho link xuống dòng", () => {
    const view = readHome("schedule-view.tsx");

    expect(view).toContain('"Chưa hẹn video"');
    expect(view).not.toContain("chưa hẹn video nào");
    expect(ruleOf(css, ".ui-ag-gap")).toContain("flex-wrap: wrap");
  });

  it("AC-8 [YC-2]: tên kênh và tên video trong lịch đăng được xuống dòng, không cắt một dòng", () => {
    expect(ruleOf(css, ".ui-ag-ch")).not.toContain("nowrap");
    expect(ruleOf(css, ".ui-ag-top")).toContain("flex-wrap: wrap");
    expect(ruleOf(css, ".ui-ag-n")).toContain("-webkit-line-clamp: 2");
  });

  it("AC-7 [YC-1]: ô chữ thumbnail tối đa 2 dòng", () => {
    expect(ruleOf(css, ".ui-thumb-text")).toContain("-webkit-line-clamp: 2");
  });
});

describe("fixture thẻ kênh luôn đủ trường ảnh", () => {
  it("F1 [YC-1]: mọi fixture video vừa đăng có coverUrl để typecheck không đỏ", () => {
    const fixtures = ["render-channel-views.test.ts", "../../lib/home/channel-card-model.test.ts"];
    const lines = fixtures.flatMap((file) => readHome(file).split("\n")).filter((line) => line.includes("thumbText:"));

    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter((line) => !line.includes("coverUrl"))).toEqual([]);
  });
});

describe("thẻ việc ở điện thoại", () => {
  it("AC-8 [YC-2]: ẩn ô ảnh 56px để chữ thumbnail không bẻ giữa từ, thẻ thành một cột", () => {
    const css = readHome("home.css");
    const phone = css.slice(css.indexOf("@media (max-width: 720px)"));

    expect(ruleOf(phone, ".ui-task")).toContain("grid-template-columns: minmax(0, 1fr)");
    expect(ruleOf(phone, ".ui-tw")).toContain("display: none");
  });
});
