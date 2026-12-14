import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/channel-switch", () => ({ ChannelSwitch: () => createElement("i", null, "CHANNEL-SWITCH-MARKER") }));
vi.mock("@/components/crew/studio-pause-header", () => ({ StudioPauseHeader: () => null }));
vi.mock("@/app/login/actions", () => ({ logoutAction: vi.fn() }));

import MorePage from "./page";

describe("MorePage (/studio)", () => {
  it("AC-2: không còn bộ chọn kênh (đã chuyển lên thanh trên)", () => {
    const markup = renderToStaticMarkup(createElement(MorePage));

    expect(markup).not.toContain("CHANNEL-SWITCH-MARKER");
  });
});

describe("MorePage nhóm (AC-7)", () => {
  const markup = () => renderToStaticMarkup(createElement(MorePage));

  it("AC-7: chia 2 nhóm 'Hay dùng' và 'Cài đặt & hệ thống'", () => {
    const html = markup();

    expect(html).toContain("Hay dùng");
    expect(html).toContain("Cài đặt &amp; hệ thống");
    expect(html.indexOf("Hay dùng")).toBeLessThan(html.indexOf("Cài đặt &amp; hệ thống"));
    expect(html.indexOf("Kiểm kịch bản")).toBeLessThan(html.indexOf("Cài đặt &amp; hệ thống"));
    expect(html.indexOf("Quy trình")).toBeGreaterThan(html.indexOf("Cài đặt &amp; hệ thống"));
  });

  it("AC-7: không còn 'Truyện mới' lặp", () => {
    expect(markup()).not.toContain("Truyện mới");
  });

  it("AC-7: khối tài khoản chỉ hiện dưới lg", () => {
    const html = markup();
    const account = html.match(/<section aria-label="Tài khoản" class="([^"]*)"/);

    expect(account?.[1]).toContain("lg:hidden");
    expect(html).toContain("Đăng xuất");
  });
});
