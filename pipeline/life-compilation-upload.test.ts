import { expect, it, vi } from "vitest";
import { publishToYoutube } from "./youtube";

/** A compilation's own chapter may be clear while a retained member remains frozen. */
const upload = vi.hoisted(() => ({ tracker: vi.fn(), reason: vi.fn(), update: vi.fn(), source: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: upload.source }) }), update: () => ({ set: (patch: unknown) => { upload.update(patch); return { where: upload.reason }; } }) }) }));
vi.mock("./progress", () => ({ Tracker: upload.tracker }));
vi.mock("@/lib/story/life-elder-hold", () => ({ hasLifeElderRewriteHold: async () => false, hasLifeElderVideoPublicationHold: async () => true }));

it("AC-5 uploader rejects a frozen compilation member before starting remote work", async () => {
  upload.source.mockResolvedValue([{ id: 3, chapterId: 2, uploadStatus: "uploading", meta: { compilation: { videoIds: [1, 2] } } }]);
  await expect(publishToYoutube(3, { long: "/unused", longAssetId: 10 })).resolves.toBeUndefined();
  expect(upload.tracker).not.toHaveBeenCalled();
  expect(upload.update).toHaveBeenCalledWith(expect.objectContaining({ uploadError: expect.any(String) }));
});

it("AC-5 uploader rechecks a revoked direct replacement even after renderer clears hold metadata", async () => {
  upload.tracker.mockClear();
  upload.update.mockClear();
  upload.source.mockResolvedValue([{ id: 88, chapterId: 2, uploadStatus: "uploading", meta: {} }]);
  await expect(publishToYoutube(88, { long: "/unused", longAssetId: 10 })).resolves.toBeUndefined();
  expect(upload.tracker).not.toHaveBeenCalled();
  expect(upload.update).toHaveBeenCalledWith(expect.objectContaining({ uploadError: expect.any(String) }));
});
