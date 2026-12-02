import { describe, expect, it } from "vitest";
import { productionStage, assetLinks } from "./studio-command";

const queued = { status: "queued" as const, uploadStatus: "none" as const, steps: {} };

describe("productionStage", () => {
  it("shows a recorded active step and reports only its measured progress", () => {
    const step = { state: "run", long: { done: 3, total: 8 }, log: [] };
    expect(productionStage({ ...queued, status: "rendering", steps: { tts: { state: "done", log: [] }, images: step } }))
      .toEqual({ label: "Ảnh cảnh", progress: { done: 3, total: 8 } });
  });

  it("does not infer progress from a completed prior render", () => {
    expect(productionStage({ ...queued, steps: { video: { state: "done", log: [] } } }))
      .toEqual({ label: "Chờ sản xuất", progress: null });
  });

  it("prioritizes real upload failures and review states over stale running steps", () => {
    const steps = { video: { state: "run", log: [] } };
    expect(productionStage({ ...queued, status: "ready", uploadStatus: "failed", steps }).label).toBe("Lỗi đăng video");
    expect(productionStage({ ...queued, status: "awaiting_approval", steps }).label).toBe("Chờ duyệt");
    expect(productionStage({ ...queued, status: "failed", waiting: true, steps }).label).toBe("Chờ duyệt");
  });
});

describe("assetLinks", () => {
  it("separates audio from video, thumbnail and upload artifacts", () => {
    const assets = { "long.mp4": 42, "thumbnail.jpg": 6, "narration.m4a": 7 };
    expect(assetLinks(10, assets, "audio").map(({ label }) => label)).toEqual(["Giọng đọc"]);
    expect(assetLinks(10, assets, "video").map(({ label }) => label)).toEqual(["Video dài", "Ảnh bìa"]);
  });

  it("links only canonical assets actually present with their observed version", () => {
    expect(assetLinks(10, { "long.mp4": 42, "owner-revision-test.mp4": 42, "short.mp4": 0, "narration.m4a": 7 }))
      .toEqual([
        { label: "Video dài", href: "/api/videos/10/long.mp4?v=42" },
        { label: "Giọng đọc", href: "/api/videos/10/narration.m4a?v=7" },
      ]);
  });
});
