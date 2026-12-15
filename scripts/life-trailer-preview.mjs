/** Run: MATON_AGY_BIN=/absolute/agy node --env-file=.env.local scripts/life-trailer-preview.mjs */
import { build } from "esbuild";
import { chmod, mkdir, readFile, rm, symlink } from "node:fs/promises";
import path from "node:path";

const previewDirectory = "/tmp/lto-preview/v3a";
const repositoryDirectory = process.cwd();
await mkdir(previewDirectory, { recursive: true, mode: 0o700 });
await chmod(previewDirectory, 0o700);
try {
  await symlink(path.join(repositoryDirectory, "node_modules"), path.join(previewDirectory, "node_modules"));
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}

const bundlePath = path.join(previewDirectory, "preview-runtime.mjs");
const telemetryReplacements = {
  "usage.ts": "export async function recordUsage() {}",
  "codex-limits.ts": "export async function recordCodexLimits() {}",
  "job-usage.ts": "export function buildUsageDelta(input) { return input; } export function recordJobUsage() {}",
};

try {
  await build({
    entryPoints: ["scripts/life-trailer-preview.mts"],
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    outfile: bundlePath,
    plugins: [{
      name: "preview-read-only-isolation",
      setup(builder) {
        builder.onResolve({ filter: /^@\/db$/ }, () => ({ path: path.join(repositoryDirectory, "scripts/life-trailer-preview-db.ts") }));
        builder.onLoad({ filter: /\/(usage|codex-limits|job-usage)\.ts$/ }, (args) => ({ contents: telemetryReplacements[path.basename(args.path)], loader: "js" }));
        builder.onResolve({ filter: /^@\/lib\/secrets$/ }, () => ({ path: path.join(repositoryDirectory, "scripts/life-trailer-preview-secrets.ts") }));
        builder.onLoad({ filter: /\/tts-vieneu\.ts$/ }, async (args) => {
          const source = await readFile(args.path, "utf8");
          const workerPath = 'path.join(import.meta.dirname, "tts_vieneu.py")';
          if (!source.includes(workerPath)) throw new Error("VieNeu worker path boundary changed; review preview adapter");

          const contents = source.replace(workerPath, 'path.join(process.cwd(), "pipeline/tts_vieneu.py")');

          return { contents, loader: "ts" };
        });
      },
    }],
  });
  await import(bundlePath);
} finally {
  await rm(bundlePath, { force: true });
}
