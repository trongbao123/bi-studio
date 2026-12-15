import { afterEach, expect, it, vi } from "vitest";

/** Rendering failures must leave an incomplete export retryable. */
const drawing = vi.hoisted(() => ({ draw: vi.fn() }));
vi.mock("./images", () => ({ drawImage: drawing.draw }));
vi.mock("./ffmpeg", async original => ({ ...(await original<typeof import("./ffmpeg")>()), ffmpeg: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it("AC-4 rejects a partial A/B/C thumbnail set after ordinary image failures", async () => {
  const { lifeThumbnails } = await import("./render");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "life-incomplete-"));
  drawing.draw.mockResolvedValueOnce("ok").mockRejectedValue(new Error("image failed"));
  try {
    await expect(lifeThumbnails({ dir, m: { thumbnailText: "Tôi giữ nhà cho mình", thumbnailPrompt: "A father waits", characterLook: "Vietnamese father" }, number: 1, title: "Tôi giữ nhà", thumbnailRules: "Daylight", log: vi.fn() })).rejects.toThrow(/ba thumbnail|A\/B\/C/);
    expect(drawing.draw).toHaveBeenCalledTimes(3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
