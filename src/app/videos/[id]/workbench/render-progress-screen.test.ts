import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RenderProgressCenter } from "./render-progress-screen";
import { describeRenderProgress } from "./render-progress-view";

const now = new Date("2026-12-27T07:32:20Z");

function markup(status: string, sections: unknown, videoState = "run") {
  const view = describeRenderProgress({
    videoId: 7, status, updatedAt: "2026-12-27T07:32:00Z", now, assets: {}, webImages: [],
    approval: { approvedAt: null, isSuperseded: false }, failureText: status === "failed" ? "Máy hết bộ nhớ." : null, holdReason: null,
    progress: { steps: { video: { state: videoState, startedAt: "2026-12-27T07:07:00Z", log: [] } }, sections } as never,
  });

  return renderToStaticMarkup(createElement(RenderProgressCenter, { view, onRerender: status === "failed" ? () => {} : null }));
}

const sections = { total: 2, items: [{ i: 0, start: 0, end: 114, state: "done", startedAt: "2026-12-27T07:07:00Z", file: "preview-01.mp4", assetId: 11 }] };

describe("màn tiến độ dựng", () => {
  it("AC-8 [YC-1] phát đoạn xong qua route file và có nút Đoạn mới nhất", () => {
    const html = markup("rendering", sections);

    expect(html).toContain('src="/api/videos/7/preview-01.mp4?v=11"');
    expect(html).toContain("Đoạn mới nhất");
  });

  it("AC-10 [YC-1] đang ghép không có nút Dựng lại", () => {
    expect(markup("rendering", sections)).not.toContain("Dựng lại");
  });

  it("AC-12 [YC-1] không còn câu vẽ sau khi ghép", () => {
    expect(markup("rendering", sections)).not.toContain("Vẽ sau khi ghép xong");
  });

  it("AC-13 [YC-1] không có sections thì ghi rõ", () => {
    expect(markup("rendering", undefined, "done")).toContain("Lượt dựng này chưa ghi từng đoạn");
  });

  it("AC-15 [YC-1] dựng lỗi có nút Dựng lại từ đầu", () => {
    expect(markup("failed", sections)).toContain("Dựng lại từ đầu");
  });
});
