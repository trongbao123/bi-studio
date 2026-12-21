import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DoctorPanel } from "./doctor-panel";
import { HeldChapterEditor } from "./held-editor";
import { HeldSubmitButton } from "./held-submit-button";

const source = { chapterId: 5, videoId: 9, version: "v1" };
const renderEditor = () => renderToStaticMarkup(createElement(HeldChapterEditor, { source, content: "Nội dung gốc", issues: ["cảnh báo tuổi"] }));

it("AC-13 editor Held không còn nút gửi trong form; có aria-busy và id edit-held", () => {
  const html = renderEditor();
  expect(html).toContain('id="edit-held"');
  expect(html).toContain('aria-busy="false"');
  expect(html).not.toContain('type="submit"');
  expect(html).not.toContain("Lưu và dựng lại");
  expect(html).toContain("Xem tiến trình");
  expect(html).toContain("cảnh báo tuổi");
});

it("AC-1/H3 nút ngoài form gửi qua thuộc tính form=edit-held", () => {
  const html = renderToStaticMarkup(createElement(HeldSubmitButton, { label: "Lưu và dựng lại" }));
  expect(html).toContain('form="edit-held"');
  expect(html).toContain('type="submit"');
  expect(html).toContain("Lưu và dựng lại");
});

it("AC-13/AC-16 DoctorPanel giữ điểm tổng, thanh trục role=meter và nhãn đạt", () => {
  const doctor = { score: 74, axes: [{ label: "Cốt truyện", max: 20, points: 16, reason: undefined, turnCount: undefined }], weakestAct: null };
  const html = renderToStaticMarkup(createElement(DoctorPanel, { doctor }));
  expect(html).toContain("74");
  expect(html).toContain('role="meter"');
  expect(html).toContain('aria-valuenow="16"');
  expect(html).toContain("Cần xem");
});
