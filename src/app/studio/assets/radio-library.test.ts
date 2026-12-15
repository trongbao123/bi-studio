import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RadioScene } from "../../../../pipeline/enums/RadioScene.enum";
import { RadioLibrary } from "./radio-library";

vi.mock("./radio-actions", () => ({
  retryPendingRadioImport: vi.fn(), searchPixabay: vi.fn(), addRadioClip: vi.fn(), setRadioClipDisabled: vi.fn(), changeRadioClipScene: vi.fn(),
}));

const clip = {
  id: 7, scene: RadioScene.Market, seconds: 19, disabled: true, status: "ready" as const,
  posterUrl: "/poster.jpg", previewUrl: "/clip.mp4", pageUrl: "https://pixabay.com/videos/id-7/",
  usageCount: 3, videos: [{ id: 27, title: "Chuyện đầu chợ" }],
};

describe("thư viện nền video", () => {
  it("AC-1,2: lọc qua URL, hiện khung đầu, nguồn, lượt dùng, video và thao tác khôi phục", () => {
    const html = renderToStaticMarkup(createElement(RadioLibrary, { scene: RadioScene.Market, clips: [clip] }));
    expect(html).toContain("kind=backgrounds&amp;scene=market");
    expect(html).toMatch(/<video(?=[^>]*controls)(?=[^>]*preload="none")(?=[^>]*poster="\/poster.jpg")(?=[^>]*src="\/clip.mp4")/);
    expect(html).toContain(clip.pageUrl);
    expect(html).toContain("19 giây");
    expect(html).toContain("3 lượt dùng");
    expect(html).toContain("Chuyện đầu chợ");
    expect(html).toContain('href="/videos/27"');
    expect(html).toContain("Khôi phục");
    expect(html).toContain("Đổi bối cảnh");
  });

  it("AC-3: báo trạng thái chờ xử lý và cho tìm Pixabay cả khi thư viện chưa có clip sẵn sàng", () => {
    const html = renderToStaticMarkup(createElement(RadioLibrary, {
      clips: [{ ...clip, disabled: false, status: "pending", videos: [] }],
    }));
    expect(html).toContain("Đang chờ xử lý");
    expect(html).toContain("Xếp lại");
    expect(html).toContain("Tìm trên Pixabay");
  });
});
