import { expect, it } from "vitest";
import { lifeDoctorPrompt } from "./life-doctor";
import { architectContext } from "./life-plot-options";

it("chỉ thêm bản học khi có dữ liệu tham khảo", () => {
  const chapter = { title: "Mẹ về quê", outline: "Một gia đình", number: 1 };
  const lesson = "8/10 video mở bằng một lựa chọn khó.";
  for (const prompt of [
    (referenceLesson?: string) => architectContext({ ...chapter, referenceLesson }),
    (referenceLesson?: string) => lifeDoctorPrompt({ paras: ["Mẹ về."], referenceLesson }).prompt,
  ]) {
    expect(prompt(lesson)).toContain(lesson);
    expect(prompt()).not.toContain("BẢN HỌC CẤU TRÚC");
    expect(prompt("")).toBe(prompt());
  }
});
