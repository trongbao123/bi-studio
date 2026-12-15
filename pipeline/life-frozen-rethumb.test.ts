import { expect, it, vi } from "vitest";
import { lifeRethumb } from "./life-rethumb";

/** All destructive work stays outside the frozen-original guard. */
const source = vi.hoisted(() => ({ read: vi.fn(), release: vi.fn(), upload: vi.fn(), generate: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: source.read }) }) }) }));
vi.mock("@/lib/secrets", () => ({ loadSecrets: vi.fn() }));
vi.mock("@/lib/ai", () => ({ textProvider: () => ({ generateJson: source.generate }) }));
vi.mock("./release", () => ({ ensureRelease: source.release, uploadAsset: source.upload }));
vi.mock("./render", () => ({ lifeThumbnails: vi.fn() }));

it.each(["pending", "generating", "awaiting_approval", "superseded"])("AC-5 freezes original thumbnail assets in %s", async state => {
  source.read.mockResolvedValue([{ id: 1, chapterId: 2, meta: { slimRewriting: true, elderRewriteState: state } }]);
  await expect(lifeRethumb(1)).rejects.toThrow(/giữ|đóng băng/);
  expect(source.generate).not.toHaveBeenCalled();
  expect(source.release).not.toHaveBeenCalled();
  expect(source.upload).not.toHaveBeenCalled();
});
