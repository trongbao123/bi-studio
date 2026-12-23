import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ChannelMenuList } from "./sidebar-channel-menu";
import { MachineCardView } from "./sidebar-machine";
import { TodayBadgeView } from "@/components/today-badge";
import { SidebarAccountView } from "./sidebar-account";

vi.mock("@/app/actions", () => ({ setViewChannelAction: vi.fn() }));
vi.mock("@/app/login/actions", () => ({ logoutAction: vi.fn() }));

const OPTIONS = [{ key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng" }, { key: "lich-su", name: "Sử Ký Kể Chuyện" }];
const COUNTS = { all: 38, byChannel: { "chuyen-doi": 23, "lich-su": 15 } };

it("AC-9: danh sách chọn kênh có 'Tất cả kênh' đầu tiên, mỗi kênh kèm số việc, mục đang chọn aria-checked", () => {
  const html = renderToStaticMarkup(React.createElement(ChannelMenuList, { options: OPTIONS, current: "lich-su", counts: COUNTS, onPick: vi.fn() }));
  expect(html.match(/role="menuitemradio"/g)).toHaveLength(3);
  expect(html.indexOf("Tất cả kênh")).toBeLessThan(html.indexOf("Chuyện Đời Lắng Đọng"));
  expect(html).toContain(">38<");
  expect(html).toContain(">23<");
  expect(html).toContain(">15<");
  expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
  expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*Sử Ký Kể Chuyện/);
});

it("AC-9: chưa chọn kênh (null) thì 'Tất cả kênh' được chọn", () => {
  const html = renderToStaticMarkup(React.createElement(ChannelMenuList, { options: OPTIONS, current: null, counts: COUNTS, onPick: vi.fn() }));
  expect(html).toMatch(/aria-checked="true"[^>]*>[\s\S]*?Tất cả kênh/);
});

it("AC-19: ô máy rảnh khi không dựng và không hàng chờ", () => {
  const html = renderToStaticMarkup(React.createElement(MachineCardView, { rendering: null, queued: 0 }));
  expect(html).toContain("Máy đang rảnh");
  expect(html).not.toContain("role=\"progressbar\"");
});

it("AC-19: ô máy đang dựng hiện số chương, phần trăm và hàng chờ, link tới video", () => {
  const html = renderToStaticMarkup(React.createElement(MachineCardView, { rendering: { id: 12, number: 39, pct: 58, live: "Dựng clip", updatedAt: "" }, queued: 2 }));
  expect(html).toContain("Máy đang dựng Ch.39");
  expect(html).toContain("58%");
  expect(html).toContain("hàng chờ 2");
  expect(html).toContain('href="/videos/12"');
});

it("AC-19: badge số việc — 99 giữ nguyên, 100 trở lên hiện 99+ nhưng aria-label vẫn nói số thật; 0 thì không hiện", () => {
  expect(renderToStaticMarkup(React.createElement(TodayBadgeView, { count: 99 }))).toContain(">99<");
  const big = renderToStaticMarkup(React.createElement(TodayBadgeView, { count: 100 }));
  expect(big).toContain(">99+<");
  expect(big).toContain('aria-label="100 việc cần bạn"');
  expect(renderToStaticMarkup(React.createElement(TodayBadgeView, { count: 0 }))).toBe("");
});

it("AC-19: dòng tài khoản 'Chủ kênh · Bi-Studio' có nút đăng xuất", () => {
  const html = renderToStaticMarkup(React.createElement(SidebarAccountView));
  expect(html).toContain("Chủ kênh");
  expect(html).toContain("Bi-Studio");
  expect(html).toContain('aria-label="Đăng xuất"');
});
