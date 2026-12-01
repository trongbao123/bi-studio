// Đo thật trên Kaggle (P0 kế hoạch GPU): chạy kaggle/spike/run.py, in results.json + số phút GPU đã dùng.
// Chạy: pnpm exec tsx --env-file=<.env có KAGGLE_USERNAME/KAGGLE_API_TOKEN> scripts/kaggle-spike.mts [--out thư-mục] [--only mục1,mục2]
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createDataset, deleteDataset, downloadTo, kaggleAuth, kernelOutput, kernelState, pushKernel } from "../pipeline/kaggle";

const POLL_MS = 20_000;
const MS_PER_MINUTE = 60_000;
const MAX_WAIT_MINUTES = 55;

const outIndex = process.argv.indexOf("--out");
const outDir = path.resolve(outIndex >= 0 ? process.argv[outIndex + 1] : ".render/kaggle-spike");

const onlyIndex = process.argv.indexOf("--only");
const only = onlyIndex >= 0 ? process.argv[onlyIndex + 1].split(",") : [];

const auth = kaggleAuth();
if (!auth) throw new Error("Thiếu KAGGLE_USERNAME / KAGGLE_API_TOKEN");
await mkdir(outDir, { recursive: true });
const stamp = Date.now().toString(36);
const dataset = `mts-spike-data-${stamp}`;
const slug = `mts-spike-run-${stamp}`;
const files = [{ name: "BeVietnamPro-Bold.ttf", path: path.resolve("pipeline/fonts/BeVietnamPro-Bold.ttf") }];
if (only.length) {
  const sections = path.join(outDir, "sections.txt");
  await writeFile(sections, only.join("\n"));
  files.push({ name: "sections.txt", path: sections });
}
await createDataset(auth, { slug: dataset, title: dataset, files });
const startedAt = Date.now();
console.log(`Đẩy kernel — ${await pushKernel(auth, { slug, title: slug, datasetSlug: dataset, scriptPath: path.resolve("kaggle/spike/run.py") })}`);

let phase = "queued";
const deadline = startedAt + MAX_WAIT_MINUTES * MS_PER_MINUTE;
while (Date.now() < deadline && phase !== "done" && phase !== "failed") {
  await new Promise((r) => setTimeout(r, POLL_MS));
  phase = (await kernelState(auth, slug).catch(() => ({ phase: "queued" as const }))).phase;
}
const minutes = (Date.now() - startedAt) / MS_PER_MINUTE;
console.log(`Kernel ${phase} sau ${minutes.toFixed(1)} phút (tính cả hàng đợi + tạo dataset)`);

const out = await kernelOutput(auth, slug);
await writeFile(path.join(outDir, "kernel.log"), out.log);
for (const f of out.files) await downloadTo(f.url, path.join(outDir, path.basename(f.fileName)));
console.log(`Đã lưu ${out.files.length} file vào ${outDir}; log ${out.log.length} ký tự`);
await deleteDataset(auth, dataset);
