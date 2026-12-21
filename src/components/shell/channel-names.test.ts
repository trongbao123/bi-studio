import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ChannelSegment } from "@/app/_home/channel-segment";

vi.mock("@/app/actions", () => ({ setViewChannelAction: vi.fn() }));

it("L-0002: bộ lọc kênh <1024px dùng tên ngắn để nút không bị cắt ở 390px", () => {
  const html = renderToStaticMarkup(createElement(ChannelSegment, {
    options: [{ key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng" }, { key: "lich-su", name: "Sử Ký Kể Chuyện" }], current: null, counts: { all: 3, byChannel: {} },
  }));

  expect(html).toContain("Chuyện Đời<");
  expect(html).toContain("Sử Ký<");
  expect(html).not.toContain("Lắng Đọng");
});
