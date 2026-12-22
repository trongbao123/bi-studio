import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/channel-switch", () => ({ ChannelSwitch: () => createElement("i", null, "CHANNEL-SWITCH-MARKER") }));
vi.mock("@/components/crew/studio-pause-header", () => ({ StudioPauseHeader: () => null }));
vi.mock("@/app/login/actions", () => ({ logoutAction: vi.fn() }));
vi.mock("./hub/hub-signals", () => ({ HubSignals: () => createElement("i", null, "HUB-SIGNALS-MARKER") }));

import MorePage from "./page";

describe("MorePage (/studio)", () => {
  it("AC-2: không còn bộ chọn kênh (đã chuyển lên thanh trên)", () => {
    const markup = renderToStaticMarkup(createElement(MorePage));

    expect(markup).not.toContain("CHANNEL-SWITCH-MARKER");
  });
});

describe("MorePage nhóm (AC-2)", () => {
  const markup = () => renderToStaticMarkup(createElement(MorePage));

  it("AC-2: chia 4 nhóm đúng thứ tự", () => {
    const html = markup();
    const positions = ["Dây chuyền làm video", "Kho và thị trường", "Máy và hạn mức", "Học hỏi và cài đặt"].map(label => html.indexOf(label));

    expect(positions.every(position => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("AC-2: Hạn mức nằm sau tiêu đề Máy và hạn mức, trước Học hỏi", () => {
    const html = markup();

    expect(html.indexOf("Hạn mức và chi phí")).toBeGreaterThan(html.indexOf(">Máy và hạn mức<"));
    expect(html.indexOf("Hạn mức và chi phí")).toBeLessThan(html.indexOf(">Học hỏi và cài đặt<"));
  });

  it("AC-5: trang hiện khối tín hiệu hạn mức", () => {
    expect(markup()).toContain("HUB-SIGNALS-MARKER");
  });

  it("AC-2: không còn 'Truyện mới' lặp", () => {
    expect(markup()).not.toContain("Truyện mới");
  });

  it("AC-2: khối tài khoản chỉ hiện dưới lg", () => {
    const html = markup();
    const account = html.match(/<section aria-label="Tài khoản" class="([^"]*)"/);

    expect(account?.[1]).toContain("lg:hidden");
    expect(html).toContain("Đăng xuất");
  });

  it("AC-11: dùng biến token chung có fallback, không còn lớp glass cũ", () => {
    const html = markup();

    expect(html).toContain("var(--panel,");
    expect(html).not.toContain("glass");
  });

  it("AC-2: số mục đếm đúng thẻ hiển thị trên máy tính (16, không tính khối tài khoản)", () => {
    const html = markup();

    expect(html).toContain("16 mục");
    expect(html).not.toContain("17 mục");
  });
});
