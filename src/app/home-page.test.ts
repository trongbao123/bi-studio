import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChannelHealthView, ImageQuotaAlertView } from "./home-sections";

const NAMES = { "lich-su": "Sử Ký Kể Chuyện", "chuyen-doi": "Chuyện Đời Lắng Đọng" };

describe("ChannelHealthView", () => {
  it("AC-3: hiện lượt xem, CTR, % còn ở phút 2 và nhãn cửa sổ", () => {
    const health = [{ channel: "lich-su", views: 12345, videoCount: 7, ctr: 4.56, min2: 38.2 }];

    const markup = renderToStaticMarkup(createElement(ChannelHealthView, { health, names: NAMES }));

    expect(markup).toContain("Sức khoẻ kênh");
    expect(markup).toContain("Sử Ký Kể Chuyện");
    expect(markup).toContain("12.345");
    expect(markup).toContain("28 ngày · 7 video gần nhất");
    expect(markup).toContain("4,6%");
    expect(markup).toContain("38%");
  });

  it("AC-3: ba số đo xếp 1 cột ở điện thoại, 3 cột từ sm", () => {
    const health = [{ channel: "lich-su", views: 1, videoCount: 1, ctr: 1, min2: 1 }];

    const markup = renderToStaticMarkup(createElement(ChannelHealthView, { health, names: NAMES }));

    expect(markup).toContain("grid-cols-1 gap-3 sm:grid-cols-3");
  });

  it("AC-3: thiếu số thì 'chưa có số'", () => {
    const health = [{ channel: "chuyen-doi", views: null, videoCount: 0, ctr: null, min2: null }];

    const markup = renderToStaticMarkup(createElement(ChannelHealthView, { health, names: NAMES }));

    expect(markup).toContain("chưa có số");
    expect(markup).not.toContain("NaN");
  });
});

describe("ImageQuotaAlertView", () => {
  it("AC-4: hết lượt vẽ ảnh thì cảnh báo role=alert dẫn tới /usage", () => {
    const markup = renderToStaticMarkup(createElement(ImageQuotaAlertView, { exhausted: true }));

    expect(markup).toContain('role="alert"');
    expect(markup).toContain("AI vẽ ảnh hết lượt — video mới đang đứng chờ");
    expect(markup).toContain('href="/usage"');
  });

  it("AC-4: còn lượt thì không hiện gì", () => {
    expect(renderToStaticMarkup(createElement(ImageQuotaAlertView, { exhausted: false }))).toBe("");
  });
});
