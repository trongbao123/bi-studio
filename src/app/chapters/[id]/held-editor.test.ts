import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DoctorPanel } from "./doctor-panel";
import { HeldChapterEditor, submitWithoutReset } from "./held-editor";

const source = { chapterId: 5, videoId: 9, version: "v1" };
const CONTENT = "Mở đầu.\n\nBà Hạnh năm nay 67 tuổi.\n\nĐêm đó bà không dọn.";
const renderEditor = () => renderToStaticMarkup(createElement(HeldChapterEditor, {
  source, content: CONTENT, issues: ["cảnh báo tuổi"], invitation: { text: "Bà Hạnh", position: 40, offset: 10 }, actLabels: ["Bữa tối", "Tiếng đũa"], blockActs: [1, 1, 2],
}));

it("AC-4/AC-5 form id edit-held gửi content = toàn văn ghép lại từ khối, có aria-busy", () => {
  const html = renderEditor();
  expect(html).toContain('id="edit-held"');
  expect(html).toContain('aria-busy="false"');
  expect(html).toMatch(/<input type="hidden" name="content" value="Mở đầu\.\n\nBà Hạnh năm nay 67 tuổi\.\n\nĐêm đó bà không dọn\."/);
});

it("AC-5 nút Lưu và dựng lại nằm ở thanh dính đáy trong form và khoá khi chưa tích đồng ý", () => {
  const html = renderEditor();
  expect(html).toContain("ch-nb-bar");
  expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""[^>]*>Lưu và dựng lại|<button[^>]*disabled=""[^>]*type="submit"[^>]*>Lưu và dựng lại/);
  expect(html).toContain('name="acceptWarnings"');
  expect(html).toContain("Xem tiến trình");
});

it("AC-4/AC-10 băng cảnh báo giữ lý do và có nút Tới cảnh báo 1/1", () => {
  const html = renderEditor();
  expect(html).toContain("Video #9 bị giữ");
  expect(html).toContain("cảnh báo tuổi");
  expect(html).toContain("Tới cảnh báo 1/1");
});

it("AC-13/AC-16 DoctorPanel giữ điểm tổng, thanh trục role=meter và nhãn đạt", () => {
  const doctor = { score: 74, axes: [{ label: "Cốt truyện", max: 20, points: 16, reason: undefined, turnCount: undefined }], weakestAct: null };
  const html = renderToStaticMarkup(createElement(DoctorPanel, { doctor }));
  expect(html).toContain("74");
  expect(html).toContain('role="meter"');
  expect(html).toContain('aria-valuenow="16"');
  expect(html).toContain("Cần xem");
});

/** Trình sửa của chương bị giữ không có cảnh báo tự động. */
const renderPlain = (holdReason: string | null) => renderToStaticMarkup(createElement(HeldChapterEditor, { source, content: CONTENT, issues: [], holdReason }));

it("AC-5 form không dùng form action của React nên lưu lỗi không reset ô đồng ý", () => {
  expect(renderEditor()).not.toMatch(/<form[^>]*\saction=/);
});

it("AC-5 gửi form: chặn gửi mặc định và chuyển đúng dữ liệu của form cho action", () => {
  vi.stubGlobal("FormData", class { constructor(readonly form: unknown) {} });
  const form = {};
  const preventDefault = vi.fn();
  const send = vi.fn();

  submitWithoutReset({ preventDefault, currentTarget: form } as never, send);

  expect(preventDefault).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0].form).toBe(form);
  vi.unstubAllGlobals();
});

it("AC-4 không có cảnh báo: nêu lý do bị giữ đã lưu, không bảo sửa khối vạch đỏ", () => {
  const html = renderPlain("Kịch bản nhiều thoại đối đáp");

  expect(html).toContain("Kịch bản nhiều thoại đối đáp");
  expect(html).not.toContain("vạch đỏ");
  expect(html).not.toContain("Tới cảnh báo");
});

it("AC-4 không có cảnh báo lẫn lý do lưu lại: nói rõ chưa có lý do", () => {
  const html = renderPlain(null);

  expect(html).toContain("Chưa ghi lại lý do giữ");
  expect(html).not.toContain("vạch đỏ");
});

it("AC-4 có khối cảnh báo thì vẫn chỉ tới khối vạch đỏ", () => {
  expect(renderEditor()).toContain("vạch đỏ");
});
