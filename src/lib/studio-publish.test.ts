import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";
import { reserveVideoPublish } from "./studio-publish";

const reservation = vi.hoisted(() => ({ set: vi.fn() }));
const reviewedVideo = { assets: { "long.mp4": 1 }, qc: { sourceAssetId: 1, machinePass: true, ownerOverride: true, decision: "publish" } };

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: async () => ({ pass: 80 }) }));
vi.mock("@/lib/story/videos", () => ({ dispatchPublish: async () => true }));
vi.mock("@/../pipeline/football-publication", () => ({ assertPublishable: async () => undefined }));
vi.mock("@/db/transaction", () => ({ withReservedTransaction: (work: (connection: unknown) => unknown) => work({
  execute: async () => [],
  select: () => ({ from: () => ({ where: () => Object.assign(Promise.resolve([]), { for: async () => [reviewedVideo] }) }) }),
  update: () => ({ set: (patch: unknown) => {
    reservation.set(patch);

    return { where: () => ({ returning: async () => [{ id: 3 }] }) };
  } }),
}) }));

it("AC-8 [YC-1] nút Đăng cho video sẵn sàng cũng ghi dấu chữ và ảnh đã duyệt", async () => {
  await reserveVideoPublish({ videoId: 3 });

  const [{ meta }] = reservation.set.mock.calls[0];
  expect(meta).toBeDefined();
  const { params } = new PgDialect().sqlToQuery(meta);
  const patch = JSON.parse(String(params[0]));
  expect(Date.parse(patch.ownerCopyApprovedAt)).not.toBeNaN();
});
