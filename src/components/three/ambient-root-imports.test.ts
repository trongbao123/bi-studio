import { describe, expect, it } from "vitest";
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import path from "node:path";
import { threeResolvePlugin } from "../../../pipeline/three-browser";
import { staticBundleInputs } from "./static-graph.test-util";

const ENTRY = "src/components/three/ambient-root.tsx";
const THREE_PATH = "node_modules/three/";
const BUNDLE_TIMEOUT_MS = 30_000;

describe("ambient-root: three chỉ vào qua import động", () => {
  it(
    "đồ thị tĩnh không có three, engine, world",
    async () => {
      const inputs = await staticBundleInputs(ENTRY);
      expect(inputs.length).toBeGreaterThan(0);
      const forbidden = [THREE_PATH, "src/components/three/engine.ts", "src/lib/scene3d/xianxia/world.ts"];
      expect(inputs.filter((file) => forbidden.some((part) => file.includes(part)))).toEqual([]);
    },
    BUNDLE_TIMEOUT_MS,
  );

  it(
    "toàn bộ metafile (gồm chunk động) có three",
    async () => {
      const result = await build({
        entryPoints: [path.resolve(ENTRY)],
        bundle: true,
        splitting: true,
        format: "esm",
        platform: "browser",
        write: false,
        outdir: path.resolve("static-graph-out"),
        metafile: true,
        jsx: "automatic",
        treeShaking: false,
        alias: { "@": path.resolve("src") },
        external: ["react", "react/*", "next", "next/*"],
        plugins: [threeResolvePlugin],
        logLevel: "silent",
      });
      const all = Object.values(result.metafile.outputs).flatMap((output) => Object.keys(output.inputs));
      expect(all.some((file) => file.split(path.sep).join("/").includes(THREE_PATH))).toBe(true);
    },
    BUNDLE_TIMEOUT_MS,
  );
});

describe("ambient-root: poster dự phòng của Suspense", () => {
  it("lấy cõi theo route hiện tại, không cố định về trang chủ", () => {
    const source = readFileSync(path.resolve(ENTRY), "utf8");
    expect(source).not.toMatch(/pathname:\s*"\/"/);
    expect(source).toMatch(/fallback=\{<FallbackPoster/);
  });
});

describe("ambient-root: một lần thăm dò WebGL", () => {
  it("khởi động engine lấy profile từ tier đã đo, không gọi pickProfile lần hai", () => {
    const source = readFileSync(path.resolve(ENTRY), "utf8");
    expect(source.match(/pickProfile\(/g)).toHaveLength(1);
    expect(source).toMatch(/profile:\s*profileForTier\(tier\)/);
  });
});
