import { describe, expect, it } from "vitest";
import { PromptPackError } from "./errors";
import { renderTemplate } from "./render";

describe("renderTemplate", () => {
  it("thay biến theo tên, giữ nguyên phần còn lại", () => {
    expect(renderTemplate("a {{x}} b {{y}} c {{x}}", { x: "1", y: "2" })).toBe("a 1 b 2 c 1");
  });

  it("AC-3 thiếu biến mà template cần thì throw, không render {{x}} thừa", () => {
    expect(() => renderTemplate("a {{x}} {{y}}", { x: "1" })).toThrow(PromptPackError);
    expect(() => renderTemplate("a {{x}} {{y}}", { x: "1" })).toThrow(/y/);
  });

  it("biến thừa (template không có) thì throw", () => {
    expect(() => renderTemplate("a {{x}}", { x: "1", z: "3" })).toThrow(/z/);
  });

  it("{{ lẻ và {{ có khoảng trắng giữ nguyên", () => {
    expect(renderTemplate("json {{ không đóng và {{a b}} ok", {})).toBe("json {{ không đóng và {{a b}} ok");
  });

  it("giá trị chứa $& hoặc {{y}} không bị diễn giải lại", () => {
    expect(renderTemplate("[{{x}}]", { x: "$& {{y}} $1" })).toBe("[$& {{y}} $1]");
  });

  it("Unicode tiếng Việt đi qua nguyên vẹn", () => {
    expect(renderTemplate("Chương {{ten}}: đêm khuya", { ten: "Mẹ tôi ở lại" })).toBe("Chương Mẹ tôi ở lại: đêm khuya");
  });

  it("chỉ cho phép biến trong danh sách khi truyền allowed", () => {
    expect(() => renderTemplate("a {{x}} {{q}}", { x: "1", q: "2" }, ["x"])).toThrow(/q/);
  });
});
