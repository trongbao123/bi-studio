import { describe, expect, it } from "vitest";
import { filterOptions, selectTriggerText, fold, groupOptions, moveActive, typeaheadMatch, type NavOption } from "./select-nav";

const opts: NavOption[] = [
  { value: "", label: "Mặc định (Thanh Bình)" },
  { value: "a", label: "Anh Dũng", description: "trầm ấm", group: "Giọng nam" },
  { value: "b", label: "Bảo Long", group: "Giọng nam", disabled: true },
  { value: "c", label: "Cẩm Tú", description: "nhẹ nhàng", group: "Giọng nữ" },
  { value: "d", label: "Anh Thư", group: "Giọng nữ" },
];

describe("groupOptions", () => {
  it("đặt option không nhóm lên đầu, nhóm theo thứ tự xuất hiện", () => {
    const g = groupOptions(opts);
    expect(g.map((x) => x.label)).toEqual([null, "Giọng nam", "Giọng nữ"]);
    expect(g[2].items.map((o) => o.value)).toEqual(["c", "d"]);
  });
  it("không tạo nhóm rỗng khi mọi option đều có nhóm", () => {
    expect(groupOptions(opts.slice(1)).map((x) => x.label)).toEqual(["Giọng nam", "Giọng nữ"]);
  });
});

describe("filterOptions", () => {
  it("bỏ dấu, tìm cả mô tả", () => {
    expect(filterOptions(opts, "thanh binh").map((o) => o.value)).toEqual([""]);
    expect(filterOptions(opts, "tram am").map((o) => o.value)).toEqual(["a"]);
  });
  it("chuỗi rỗng giữ hết", () => {
    expect(filterOptions(opts, "  ")).toHaveLength(opts.length);
  });
  it("fold xử lý đ", () => {
    expect(fold("Đức")).toBe("duc");
  });
});

describe("moveActive", () => {
  it("bỏ qua option khoá và dừng ở biên", () => {
    expect(moveActive(opts, 1, "ArrowDown")).toBe(3);
    expect(moveActive(opts, 4, "ArrowDown")).toBe(4);
    expect(moveActive(opts, 3, "ArrowUp")).toBe(1);
    expect(moveActive(opts, 0, "ArrowUp")).toBe(0);
  });
  it("Home/End", () => {
    expect(moveActive(opts, 2, "Home")).toBe(0);
    expect(moveActive(opts, 0, "End")).toBe(4);
  });
  it("-1 khi mọi option bị khoá", () => {
    expect(moveActive([{ value: "x", label: "x", disabled: true }], 0, "Home")).toBe(-1);
  });
});

describe("typeaheadMatch", () => {
  it("khớp tiền tố, không dấu", () => {
    expect(typeaheadMatch(opts, "c", 0)).toBe(3);
    expect(typeaheadMatch(opts, "cam", 0)).toBe(3);
  });
  it("gõ lặp một chữ thì xoay vòng", () => {
    expect(typeaheadMatch(opts, "a", 1)).toBe(4);
    expect(typeaheadMatch(opts, "aa", 4)).toBe(1);
  });
  it("bỏ qua option khoá, -1 khi không có", () => {
    expect(typeaheadMatch(opts, "b", 0)).toBe(-1);
    expect(typeaheadMatch(opts, "z", 0)).toBe(-1);
    expect(typeaheadMatch(opts, "", 0)).toBe(-1);
  });
});

describe("selectTriggerText (AC-9)", () => {
  it("có tiền tố thì 'Vai: Tất cả vai', không có thì chỉ nhãn, chưa chọn thì placeholder", () => {
    expect(selectTriggerText("Vai", "Tất cả vai", "Chọn…")).toBe("Vai: Tất cả vai");
    expect(selectTriggerText(undefined, "Tất cả vai", "Chọn…")).toBe("Tất cả vai");
    expect(selectTriggerText("Vai", undefined, "Chọn…")).toBe("Chọn…");
  });
});
