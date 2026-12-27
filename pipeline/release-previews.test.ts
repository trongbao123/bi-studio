import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { removeReleaseAssets, uploadAssetWithSignal } from "./release";

const written = vi.hoisted(() => [] as unknown[]);

vi.mock("@/db", () => ({ db: () => ({
  select: () => ({ from: () => ({ where: async () => [{ assets: {} }] }) }),
  update: () => ({ set: (values: unknown) => { written.push(values); return { where: async () => undefined }; } }),
}) }));

const assets = { "preview-01.mp4": 1, "preview-02.mp4": 2, "preview-03.mp4": 3 };

beforeEach(() => {
  written.length = 0;
  vi.stubEnv("GITHUB_ACTIONS", "true");
  vi.stubEnv("GITHUB_REPOSITORY", "owner/repo");
  vi.stubEnv("GH_TOKEN", "token");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("AC-24 [YC-1] xoá tuần tự; lỗi một file vẫn gỡ khoá file đã xoá rồi báo lỗi", async () => {
  let active = 0;
  let peak = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;

    return url.endsWith("/2") ? new Response(null, { status: 500 }) : new Response(null, { status: 204 });
  }));

  await expect(removeReleaseAssets({ videoId: 7, names: Object.keys(assets), assets })).rejects.toThrow("preview-02.mp4");

  expect(peak).toBe(1);
  const { params } = new PgDialect().sqlToQuery((written[0] as { assets: SQL }).assets);
  expect(params).toEqual(["preview-01.mp4", "preview-03.mp4"]);
});

it("AC-18 [YC-1] upload truyền AbortSignal cho kết nối", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "release-signal-"));
  const file = path.join(dir, "preview-01.mp4");
  await writeFile(file, "mp4");
  const request = vi.fn(async (_url: string, init: RequestInit) => {
    await new Response(init.body).arrayBuffer();

    return Response.json({ id: 9 });
  });
  vi.stubGlobal("fetch", request);
  const signal = new AbortController().signal;

  await expect(uploadAssetWithSignal({ videoId: 7, releaseId: 5, file, signal })).resolves.toBe(9);

  expect(request.mock.calls[0][1].signal).toBe(signal);
  await rm(dir, { recursive: true, force: true });
});
