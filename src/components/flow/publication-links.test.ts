import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { FlowData } from "@/lib/flow/model";
import { PublicationLinks } from "./publication-links";

function renderLinks(assetId: number) {
  const video = {
    id: 1, youtubeVideoId: "parent", youtubeShortId: "first",
    files: { "long.mp4": `/api/videos/1/long.mp4?v=${assetId}` },
    meta: { title: "Truyện", companionShort: { sourceAssetId: 123, youtubeId: "parent", status: "published", clips: [
      { start: 2, end: 28, status: "published", title: "Tờ giấy", youtubeId: "first", assetId: 124 },
    ] } },
  } as FlowData["video"];
  return renderToStaticMarkup(PublicationLinks({ video }));
}

it("offers exact related-video setup and accepted MP4 on the matching parent revision", () => {
  expect(renderLinks(123)).toContain("studio.youtube.com/video/first/edit");
  expect(renderLinks(123)).toContain("short-1.mp4?v=124");
});
it("withholds previous revision's TikTok upload and related-video setup after a parent replacement", () => {
  const html = renderLinks(300);
  expect(html).not.toContain("tiktok.com/upload");
  expect(html).not.toContain("studio.youtube.com/video/first/edit");
});
