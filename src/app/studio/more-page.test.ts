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
