import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/live/store", () => ({ useLive: () => ({ stats: null }) }));

import { PublicationAnalytics } from "./publication-analytics";

const PUBLICATION = {
  id: "yt1",
  episodeId: 1,
  project: "Lịch sử",
  title: "Tập 1",
  format: "Video dài",
  publishAt: null,
  initial: null,
  insight: { ctr: 4, avgViewPct: 40, min2: 61, min5: 33 },
};

describe("PublicationAnalytics", () => {
  it("AC-5: cột giữ chân đổi tên thành 'Còn ở phút 2' / 'Còn ở phút 5', không còn 30s / 1p", () => {
    const markup = renderToStaticMarkup(createElement(PublicationAnalytics, { publications: [PUBLICATION] }));

    expect(markup).toContain("Còn ở phút 2");
    expect(markup).toContain("Còn ở phút 5");
    expect(markup).not.toContain("Giữ chân 30s");
    expect(markup).not.toContain("Giữ chân 1p");
    expect(markup).toContain("61");
  });
});
