import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { storedAssets, assetWrites } = vi.hoisted(() => ({ storedAssets: { current: {} as Record<string, number> }, assetWrites: [] as unknown[] }));
vi.mock("@/db", () => ({
  db: () => ({
    select: () => ({ from: () => ({ where: async () => [{ assets: storedAssets.current }] }) }),
    update: () => ({ set: (value: unknown) => ({ where: async () => void assetWrites.push(value) }) }),
  }),
}));

import { savePlanCache } from "./release";

const RELEASE_ID = 900;
const VIDEO_ID = 7;
const staleAssets = { "long-img-0.jpg": 11, "long-img-1.jpg": 12, "long-seg-0.mp4": 13, "plan-cache.tar": 14, "long.mp4": 15, "tts-cache.tar": 16 };

let dir: string;
let calls: string[];

/** fetch giả của GitHub: ghi lại "METHOD đường-dẫn" theo thứ tự gọi; `failDelete` làm lệnh xoá asset lỗi. */
function stubGithub(failDelete = false) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${new URL(url).pathname}${new URL(url).search}`);
    if (init.method === "DELETE") return new Response(null, { status: failDelete ? 500 : 204 });
    return new Response(JSON.stringify({ id: 99 }), { status: 201 });
  }));
}

beforeEach(async () => {
  calls = [];
  assetWrites.length = 0;
  storedAssets.current = { ...staleAssets };
  dir = await mkdtemp(path.join(os.tmpdir(), "release-plan-"));
  await writeFile(path.join(dir, "long-plan.tag"), "director-v2-new");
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
const uploadIndex = () => calls.findIndex((c) => c.startsWith("POST") && c.includes("name=plan-cache.tar"));

describe("savePlanCache — release giữ ảnh cũ khi kế hoạch đổi (VIEW-ENGINE-2 review major 1)", () => {
  it("kế hoạch đổi thật: xoá ảnh/đoạn của kế hoạch cũ trên release TRƯỚC khi đẩy nhãn mới", async () => {
    stubGithub();
    await savePlanCache(VIDEO_ID, RELEASE_ID, dir, { planChanged: true });
    const deleteAt = calls.findIndex((c) => c.startsWith("DELETE"));
    expect(deleteAt).toBeGreaterThanOrEqual(0);
    expect(uploadIndex()).toBeGreaterThan(deleteAt);
    expect(deletedAssetIds()).toEqual(expect.arrayContaining([11, 12, 13]));
  });

  it("không xoá video đã đăng (long.mp4), giọng (tts-cache.tar); gói kế hoạch cũ do upload thay", async () => {
    stubGithub();
    await savePlanCache(VIDEO_ID, RELEASE_ID, dir, { planChanged: true });
    expect(deletedAssetIds()).not.toContain(15);
    expect(deletedAssetIds()).not.toContain(16);
    const written = assetWrites.map((w) => JSON.stringify(w)).join(" ");
    expect(written).toContain("long.mp4");
    expect(written).not.toContain("long-img-0.jpg");
  });

  it("xoá asset lỗi → không đẩy nhãn mới lên release (ảnh cũ + nhãn mới sẽ khớp nhầm)", async () => {
    stubGithub(true);
    await expect(savePlanCache(VIDEO_ID, RELEASE_ID, dir, { planChanged: true })).rejects.toThrow();
    expect(uploadIndex()).toBe(-1);
  });

  it("kế hoạch không đổi: chỉ đẩy gói kế hoạch, không đụng ảnh trên release", async () => {
    stubGithub();
    await savePlanCache(VIDEO_ID, RELEASE_ID, dir, { planChanged: false });
    expect(deletedAssetIds()).toEqual([14]);
    expect(uploadIndex()).toBeGreaterThanOrEqual(0);
  });
});
