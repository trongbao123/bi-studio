import path from "node:path";
import { build, type Metafile } from "esbuild";
import { threeResolvePlugin } from "../../../pipeline/three-browser";

const SRC_DIR = path.resolve("src");
const VIRTUAL_OUT_DIR = path.resolve("static-graph-out");
const EXTERNAL_PACKAGES = ["react", "react/*", "next", "next/*"];

function normalizeSlashes(file: string): string {
  return file.split(path.sep).join("/");
}

function collectStaticOutputs(outputs: Metafile["outputs"], entryOutput: string): Set<string> {
  const reached = new Set<string>();
  const pending = [entryOutput];
  while (pending.length > 0) {
    const current = pending.pop() as string;
    if (reached.has(current)) continue;
    reached.add(current);
    for (const imported of outputs[current].imports) {
      if (imported.kind === "import-statement" && outputs[imported.path]) pending.push(imported.path);
    }
  }
  return reached;
}

/** Mọi file nguồn mà entry kéo vào bằng import TĨNH bắc cầu (chunk import động không tính); chạy esbuild thật như bundle trình duyệt. */
export async function staticBundleInputs(entry: string): Promise<string[]> {
  const bundleResult = await build({
    entryPoints: [path.resolve(entry)],
    bundle: true,
    splitting: true,
    format: "esm",
    platform: "browser",
    write: false,
    outdir: VIRTUAL_OUT_DIR,
    metafile: true,
    jsx: "automatic",
    treeShaking: false,
    alias: { "@": SRC_DIR },
    external: EXTERNAL_PACKAGES,
    plugins: [threeResolvePlugin],
    logLevel: "silent",
  });
  const { outputs } = bundleResult.metafile;
  const entryOutput = Object.keys(outputs).find((key) => outputs[key].entryPoint !== undefined) as string;
  const inputs = new Set<string>();
  for (const output of collectStaticOutputs(outputs, entryOutput)) {
    for (const input of Object.keys(outputs[output].inputs)) inputs.add(normalizeSlashes(input));
  }
  return [...inputs];
}
