import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { NoticeStrip, noticeFromResult } from "./chapter-notice";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));

const render = (notice: { ok?: string; error?: string } | null) => renderToStaticMarkup(createElement(NoticeStrip, { notice, onDismiss: () => undefined }));

it("AC-13 thông báo sau Duyệt/Bỏ duyệt hiện ở dải bền: ok là role=status, lỗi là role=alert, có nút đóng", () => {
  const ok = render({ ok: "Đã duyệt — NHƯNG mở đầu CHƯA được chấm" });
  expect(ok).toContain('role="status"');
  expect(ok).toContain("CHƯA được chấm");
  expect(ok).toContain('aria-label="Đóng thông báo"');
  const error = render({ error: "Kịch bản còn lỗi sự thật" });
  expect(error).toContain('role="alert"');
  expect(error).toContain("lỗi sự thật");
});

it("không có thông báo thì không chiếm chỗ", () => {
  expect(render(null)).toBe("");
  expect(render({})).toBe("");
});

it("noticeFromResult: chỉ lỗi của server mới đẩy lên dải thông báo; thành công hoặc rỗng thì không", () => {
  expect(noticeFromResult({ error: "Bản sửa đã đổi, tải lại trang" })).toEqual({ error: "Bản sửa đã đổi, tải lại trang" });
  expect(noticeFromResult({ ok: "Đã lưu" })).toBeNull();
  expect(noticeFromResult({})).toBeNull();
  expect(noticeFromResult(undefined)).toBeNull();
});
