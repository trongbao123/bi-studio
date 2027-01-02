import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { storedAssets, assetWrites } = vi.hoisted(() => ({ storedAssets: { current: {} as Record<string, number> }, assetWrites: [] as { assets?: unknown }[] }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => [{ assets: storedAssets.current }] }) }),
    update: () => ({ set: (value: { assets?: unknown }) => ({ where: async () => void assetWrites.push(value) }) }),
  }),
}));

import { canonicalThumbnailAssetName, packPlanCache, savePlanCache, stagingAssetName, uploadAsset } from "./release";

const RELEASE_ID = 900;
const VIDEO_ID = 7;
const PLAN_TAR_ASSET_ID = 14;
const NEW_TAG = "director-v2-new";
const OLD_TAG = "director-v1-old";
const staleAssets = { "long-img-0.jpg": 11, "long-img-1.jpg": 12, "long-seg-0.mp4": 13, "plan-cache.tar": PLAN_TAR_ASSET_ID, "long.mp4": 15, "tts-cache.tar": 16 };

let dir: string;
let calls: string[];
/** Gói kế hoạch đang nằm trên release giả (null = release chưa có gói). */
let remoteTar: Buffer | null;

/** Dựng `plan-cache.tar` chứa nhãn `tag`, trả nội dung byte như release trả về khi tải asset. */
async function planTarBytes(tag: string): Promise<Buffer> {
  const sandbox = await mkdtemp(path.join(os.tmpdir(), "release-remote-"));
  await mkdir(sandbox, { recursive: true });
  await writeFile(path.join(sandbox, "long-plan.tag"), tag);
  const tar = await packPlanCache(sandbox);
  const bytes = await readFile(tar!);
  await rm(sandbox, { recursive: true, force: true });
  return bytes;
}

/** fetch giả của GitHub: ghi "METHOD đường-dẫn" theo thứ tự gọi; `failDelete` làm lệnh xoá asset lỗi 500. */
function stubGithub({ failDelete = false, failUpload = false } = {}) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const method = init.method ?? "GET";
    calls.push(`${method} ${new URL(url).pathname}${new URL(url).search}`);
    if (method === "POST" && failUpload) return new Response("boom", { status: 500 });
    if (method === "DELETE") return new Response(null, { status: failDelete ? 500 : 204 });
    if (method === "GET") return remoteTar ? new Response(new Uint8Array(remoteTar), { status: 200 }) : new Response(null, { status: 404 });
    return new Response(JSON.stringify({ id: 99 }), { status: 201 });
  }));
}

beforeEach(async () => {
  calls = [];
  assetWrites.length = 0;
  storedAssets.current = { ...staleAssets };
  remoteTar = await planTarBytes(OLD_TAG);
  dir = await mkdtemp(path.join(os.tmpdir(), "release-plan-"));
  await writeFile(path.join(dir, "long-plan.tag"), NEW_TAG);
  vi.stubEnv("GITHUB_ACTIONS", "true");
  vi.stubEnv("GITHUB_REPOSITORY", "example/studio");
  vi.stubEnv("GH_TOKEN", "fixture-token");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});

const deletedAssetIds = () => calls.filter((c) => c.startsWith("DELETE")).map((c) => Number(c.split("/").at(-1)));
const uploadIndex = () => calls.findIndex((c) => c.startsWith("POST") && c.includes("name=plan-cache"));
const firstStaleDeleteIndex = () => calls.findIndex((c) => c.startsWith("DELETE") && !c.endsWith(`/${PLAN_TAR_ASSET_ID}`));
const SQL_DIALECT = new PgDialect();

describe("savePlanCache — release giữ ảnh của kế hoạch cũ (VIEW-ENGINE-2 review vòng 1+2)", () => {
  it("nhãn trên release KHÁC nhãn local: xoá ảnh/đoạn cũ TRƯỚC khi đẩy nhãn mới, không xoá long.mp4/tts-cache.tar", async () => {
    stubGithub();
    await savePlanCache(VIDEO_ID, RELEASE_ID, dir);
    expect(firstStaleDeleteIndex()).toBeGreaterThanOrEqual(0);
    expect(uploadIndex()).toBeGreaterThan(firstStaleDeleteIndex());
    expect(deletedAssetIds()).toEqual(expect.arrayContaining([11, 12, 13]));
    expect(deletedAssetIds()).not.toContain(15);
    expect(deletedAssetIds()).not.toContain(16);
  });

  it("xoá asset lỗi → không đẩy nhãn mới (release giữ nhãn cũ ⇒ lần khôi phục sau xoá ảnh local như hành vi cũ)", async () => {
    stubGithub({ failDelete: true });
    await expect(savePlanCache(VIDEO_ID, RELEASE_ID, dir)).rejects.toThrow();
    expect(uploadIndex()).toBe(-1);
  });

  it("hai lượt: lượt 1 xoá lỗi (500), lượt 2 còn cache cùng nhãn local → lượt 2 vẫn dọn rồi mới đẩy nhãn", async () => {
    stubGithub({ failDelete: true });
    await expect(savePlanCache(VIDEO_ID, RELEASE_ID, dir)).rejects.toThrow();
    calls.length = 0;
    stubGithub();
    await savePlanCache(VIDEO_ID, RELEASE_ID, dir);
    expect(deletedAssetIds()).toEqual(expect.arrayContaining([11, 12, 13]));
    expect(uploadIndex()).toBeGreaterThan(firstStaleDeleteIndex());
  });

  it("release chưa có gói kế hoạch nhưng đang có ảnh long-img-* → dọn rồi mới đẩy nhãn", async () => {
    remoteTar = null;
    storedAssets.current = { "long-img-0.jpg": 11, "long.mp4": 15 };
    stubGithub();
    await savePlanCache(VIDEO_ID, RELEASE_ID, dir);
    expect(deletedAssetIds()).toEqual([11]);
    expect(uploadIndex()).toBeGreaterThan(firstStaleDeleteIndex());
  });

  it("nhãn trên release TRÙNG nhãn local: chỉ thay gói kế hoạch, không đụng ảnh", async () => {
    remoteTar = await planTarBytes(NEW_TAG);
    stubGithub();
    await savePlanCache(VIDEO_ID, RELEASE_ID, dir);
    expect(deletedAssetIds()).toEqual([PLAN_TAR_ASSET_ID]);
    expect(uploadIndex()).toBeGreaterThanOrEqual(0);
  });

  it("gỡ khoá khỏi videos.assets bằng SQL nguyên tử (không ghi đè cả bản đã đọc)", async () => {
    stubGithub();
    await savePlanCache(VIDEO_ID, RELEASE_ID, dir);
    const removal = SQL_DIALECT.sqlToQuery(assetWrites[0].assets as Parameters<PgDialect["sqlToQuery"]>[0]);
    expect(removal.sql).toContain("- ARRAY[");
    expect(removal.params).toEqual(expect.arrayContaining(["long-img-0.jpg", "long-img-1.jpg", "long-seg-0.mp4"]));
    expect(removal.params).not.toContain("long.mp4");
  });
});

describe("uploadAsset — không mất asset cũ khi upload lỗi", () => {
  it("upload lỗi: asset cũ không bị xoá, DB không đổi", async () => {
    storedAssets.current = { "long.mp4": 15 };
    stubGithub({ failUpload: true });
    const file = path.join(dir, "long.mp4");
    await writeFile(file, "x");
    await expect(uploadAsset(VIDEO_ID, RELEASE_ID, file, "long.mp4")).rejects.toThrow(/Upload long.mp4 lỗi/);
    expect(deletedAssetIds()).toEqual([]);
    expect(assetWrites).toEqual([]);
  });

  it("upload thành công: đẩy tên tạm → ghi DB id mới → xoá bản cũ → đổi tên về tên đích", async () => {
    storedAssets.current = { "long.mp4": 15 };
    stubGithub();
    const file = path.join(dir, "long.mp4");
    await writeFile(file, "x");
    await expect(uploadAsset(VIDEO_ID, RELEASE_ID, file, "long.mp4")).resolves.toBe(99);
    const post = calls.findIndex((c) => c.startsWith("POST") && /name=long\.new-\d+\.mp4/.test(c));
    expect(post).toBe(0);
    expect(calls[1]).toBe("DELETE /repos/example/studio/releases/assets/15");
    expect(calls[2]).toBe("PATCH /repos/example/studio/releases/assets/99");
    expect(assetWrites).toHaveLength(1);
  });

  it("tên tạm giữ đuôi file", () => expect(stagingAssetName("edit-export-3.mp4", 5)).toBe("edit-export-3.new-5.mp4"));
});

describe("tên file bìa đang được chọn", () => {
  it("bìa trinh thám vẽ lại giữ đúng tên file để lúc đăng tải được", () => {
    const assets = { "thumbnail.jpg": 200, "detective-thumbnail-0a1b2c.jpg": 200 };

    const name = canonicalThumbnailAssetName(assets);

    expect(name).toBe("detective-thumbnail-0a1b2c.jpg");
  });
});
