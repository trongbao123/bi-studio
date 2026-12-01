// Đo tốc độ dựng cảnh địa hình three.js (Chromium + SwiftShader) trên mẫu 125 khung 1920×1080.
// Chạy: pnpm exec tsx scripts/terrain-spike.mts [baseline|antialias|supersample2|grid192|lowres|all] [--out thư-mục]
// Ngưỡng của kế hoạch: ≤ 90 s/clip 5 s; > 120 s → lưới 192² hoặc 1600×900 upscale; vẫn không đạt → Kaggle chính.
import { cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { renderTerrainThree, type ThreeRenderInput } from "../pipeline/three-render";

const SAMPLE = path.resolve("pipeline/fixtures/terrain-sample");
const VARIANTS: Record<string, Pick<ThreeRenderInput, "antialias" | "supersample" | "grid" | "width" | "height">> = {
  baseline: {},
  antialias: { antialias: true },
  supersample2: { supersample: 2 },
  grid192: { grid: 192 },
  lowres: { width: 1600, height: 900 },
};
const MS_PER_SECOND = 1000;
const BUDGET_OK_S = 90;
const BUDGET_LIMIT_S = 120;

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const outDirArg = outIndex >= 0 ? args[outIndex + 1] : ".render/terrain-spike";
const outDir = path.resolve(outDirArg);
const wanted = args.find((a) => !a.startsWith("--") && a !== args[outIndex + 1]) ?? "baseline";
const names = wanted === "all" ? Object.keys(VARIANTS) : [wanted];
if (names.some((n) => !(n in VARIANTS))) throw new Error(`Biến thể không có: ${wanted}. Chọn: ${Object.keys(VARIANTS).join(", ")}, all`);

function verdict(seconds: number): string {
  if (seconds <= BUDGET_OK_S) return "ĐẠT (≤90s)";
  if (seconds <= BUDGET_LIMIT_S) return "SÁT NGƯỠNG (90–120s)";
  return "VƯỢT (>120s) → thử grid192/lowres, không được thì Kaggle chính";
}

await mkdir(outDir, { recursive: true });
const work = path.join(outDir, "work");
await cp(SAMPLE, work, { recursive: true });
let slowest = 0;
for (const name of names) {
  const out = path.join(outDir, `terrain-${name}.mp4`);
  const run = await renderTerrainThree({ dir: work, out, tileDir: path.join(outDir, "tiles"), log: (t) => console.log(`  ${t}`), ...VARIANTS[name] });
  const seconds = run.totalMs / MS_PER_SECOND;
  slowest = Math.max(slowest, seconds);
  console.log(`\n[${name}] ${run.frames} khung, ${seconds.toFixed(1)} s tổng, bộ vẽ: ${run.renderer}`);
  console.log("pha        p50 ms   p95 ms   mean ms");
  for (const [phase, v] of Object.entries(run.phases)) console.log(`${phase.padEnd(10)} ${v.p50.toFixed(1).padStart(7)} ${v.p95.toFixed(1).padStart(8)} ${v.mean.toFixed(1).padStart(9)}`);
  console.log(`mp4: ${out}`);
  console.log(`kết luận: ${verdict(seconds)}\n`);
}
console.log(`chậm nhất: ${slowest.toFixed(1)} s`);
