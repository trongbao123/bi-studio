import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DRAGON_MODEL_CREDIT, dragonCreditLine } from "@/lib/scene3d/xianxia/credits";
import AboutPage from "./page";

describe("trang công khai /about", () => {
  const html = renderToStaticMarkup(createElement(AboutPage));

  it("hiện dòng ghi công rồng lấy từ hằng số dùng chung", () => {
    expect(html).toContain(DRAGON_MODEL_CREDIT.title);
    expect(html).toContain(DRAGON_MODEL_CREDIT.author);
    expect(html).toContain(DRAGON_MODEL_CREDIT.license);
    expect(html.replaceAll("&quot;", "\"").replaceAll("&amp;", "&")).toContain(dragonCreditLine());
  });

  it("có liên kết bấm được tới nguồn và giấy phép", () => {
    expect(html).toContain(`href="${DRAGON_MODEL_CREDIT.sourceUrl}"`);
    expect(html).toContain(`href="${DRAGON_MODEL_CREDIT.licenseUrl}"`);
  });
});
