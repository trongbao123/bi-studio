import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { EditorMediaBin } from "./editor-media-bin";

it("keeps older video-level image aliases out of the exported shot catalog", () => {
  const media = [{ name: "long-img-0.jpg", ordinal: 0, src: "/api/videos/3/long-img-0.jpg?v=99" }];
  const html = renderToStaticMarkup(createElement(EditorMediaBin, { media, onPreview: vi.fn() }));
  expect(html).toContain("Tệp đính kèm của video");
  expect(html).toContain("Chưa xác nhận các tệp này thuộc bản xuất đang xem.");
  expect(html).not.toContain("Ảnh nguồn cảnh");
  expect(html).not.toContain("Cảnh 1");
});

it("keeps unattested images in a closed disclosure on a legacy export", () => {
  const media = [{ name: "long-img-9.jpg", ordinal: 9, src: "/api/videos/3/long-img-9.jpg?v=101" }];
  const html = renderToStaticMarkup(createElement(EditorMediaBin, { media, onPreview: vi.fn() }));
  expect(html).toMatch(/<details(?:\s[^>]*?)?>[\s\S]*long-img-9\.jpg[\s\S]*<\/details>/);
  expect(html).not.toMatch(/<details[^>]* open(?:=""|\s|>)/);
});
