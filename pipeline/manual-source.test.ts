import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { archiveManualInput, restoreManualInput } from "./manual-source";

const { uploadAsset, signedAssetUrl } = vi.hoisted(() => ({ uploadAsset: vi.fn(), signedAssetUrl: vi.fn() }));
vi.mock("./release", () => ({ uploadAsset, signedAssetUrl }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("manual source asset bundle", () => {
  it("restores only the exact asset's authenticated source and uploads no plaintext", async () => {
    vi.stubEnv("SECRETS_KEY", "test fixture");
    const dir = await mkdtemp(path.join(tmpdir(), "manual-source-test-"));
    const bytesByAsset = new Map<string, Buffer>();
    uploadAsset.mockImplementation(async (_videoId: number, _releaseId: number, file: string) => {
      bytesByAsset.set(path.basename(file), await readFile(file));
      return bytesByAsset.size;
    });
    signedAssetUrl.mockImplementation(async (_videoId: number, name: string) => `https://fixture.invalid/${name}`);
    vi.stubGlobal("fetch", async (url: string) => {
      const part = bytesByAsset.get(new URL(url).pathname.slice(1));
      return new Response(part ? new Uint8Array(part) : null, { status: part ? 200 : 404 });
    });

    try {
      const source = path.join(dir, "fixture.jpg");
      await writeFile(source, "raw renderer input");
      const bundle = await archiveManualInput({
        videoId: 12, releaseId: 21, assetId: 52, files: { "fixture.jpg": source }, manifest: { provenance: "captured" },
      });
      const currentAssets = Object.fromEntries(bundle.parts.map(({ name, id }) => [name, id]));
      for (const part of bytesByAsset.values()) expect(part.includes("raw renderer input")).toBe(false);

      const restored = path.join(dir, "restored");
      await mkdir(restored);
      const args = { videoId: 12, dir: restored, bundle, currentAssets };
      await expect(restoreManualInput({ ...args, assetId: 53 })).rejects.toThrow();
      const manifest = await restoreManualInput({ ...args, assetId: 52 });
      expect(JSON.parse(await readFile(manifest, "utf8"))).toEqual({ provenance: "captured" });
      expect(await readFile(path.join(restored, "fixture.jpg"), "utf8")).toBe("raw renderer input");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
