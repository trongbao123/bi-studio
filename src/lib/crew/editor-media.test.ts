import { describe, expect, it } from "vitest";
import { bodyTimeOf, editorSceneMedia, peakWaveform, previewTimeOf } from "./editor-media";

describe("editor media timeline", () => {
  it("keeps the body playhead at zero when the exported cold open is playing", () => {
    expect(bodyTimeOf({ previewTime: 3, bodyOffset: 5, seconds: 10 })).toBe(0);
    expect(previewTimeOf({ bodyTime: 7, bodyOffset: 5, seconds: 10 })).toBe(12);
    expect(bodyTimeOf({ previewTime: 20, bodyOffset: 5, seconds: 10 })).toBe(10);
  });

  it("measures only actual audio inside the requested body window across channels", () => {
    const channels = [Float32Array.from([1, 1, 0.25, 0, -0.5, 0]), Float32Array.from([1, 1, 0, -0.75, 0, 0])];
    expect(peakWaveform({ channels, startSample: 2, endSample: 6, bins: 2 })).toEqual([0.75, 0.5]);
  });

  it("keeps real silence and reports no samples when the body is outside the decoded recording", () => {
    const channels = [new Float32Array(2)];
    expect(peakWaveform({ channels, startSample: 0, endSample: 2, bins: 2 })).toEqual([0, 0]);
    expect(peakWaveform({ channels, startSample: 2, endSample: 3, bins: 2 })).toEqual([]);
  });
});

it("keeps only genuine scene image registrations, ordered by their stored sequence", () => {
  expect(editorSceneMedia({ videoId: 19, assets: {
    "long-img-12.webp": 90, "long-img-2.jpg": 81, "long-img-1.jpg": 0,
    "thumbnail.jpg": 79, "edit-source-79-0.enc": 70,
  } })).toEqual([
    { name: "long-img-2.jpg", ordinal: 2, src: "/api/videos/19/long-img-2.jpg?v=81" },
    { name: "long-img-12.webp", ordinal: 12, src: "/api/videos/19/long-img-12.webp?v=90" },
  ]);
});
