import { execFileSync } from "node:child_process";
import path from "node:path";
import type { GoldenCase } from "./golden-case";

/** Thư mục chứa `qc_scoring.py` của kernel QC. */
const QC_KERNEL_DIR = path.join(process.cwd(), "kaggle/qcvlm");

/** Đầu vào `chunk_prompt` cố định cho từng mẫu golden. */
const CHUNK_INPUTS: Record<string, Record<string, unknown>> = {
  qc_chunk_basic: { count: 8, step: 3, t0: 0, t1: 24, narration: "Cô gái đứng một mình trước cổng làng.", context: "Kênh kể chuyện đời thường." },
  qc_chunk_no_narration: { count: 5, step: 30, t0: 240, t1: 390, narration: "", context: "Bối cảnh ngắn." },
  qc_chunk_long_context: { count: 8, step: 3, t0: 48, t1: 72.4, narration: "Lời kể.", context: "Ngữ cảnh dài ".repeat(80) },
};

/** Mã Python dựng chuỗi chunk; nhận template qua biến môi trường nếu hàm cần template (bản mới), bỏ qua nếu bản cũ. */
const CHUNK_SCRIPT = `
import inspect, json, os, sys
sys.path.insert(0, ${JSON.stringify(QC_KERNEL_DIR)})
import qc_scoring
o = json.loads(os.environ["QC_CASE_INPUT"])
needs_template = len(inspect.signature(qc_scoring.chunk_prompt).parameters) > 1
text = qc_scoring.chunk_prompt(o, os.environ["QC_TEMPLATE"]) if needs_template else qc_scoring.chunk_prompt(o)
sys.stdout.buffer.write(text.encode("utf-8"))
`;

/** Template chưa render của `qc.chunk` từ pack đang nạp; bản cũ (chưa có kho prompt) trả rỗng. */
async function chunkTemplate(): Promise<string> {
  const output = await import("../../pipeline/qc-kaggle-output");
  const reader = (output as Record<string, unknown>).qcChunkTemplate;

  return typeof reader === "function" ? (reader as () => string)() : "";
}

/** Chạy `chunk_prompt` Python với input cố định. */
async function runChunk(input: Record<string, unknown>): Promise<string> {
  const template = await chunkTemplate();
  const env = { ...process.env, QC_CASE_INPUT: JSON.stringify(input), QC_TEMPLATE: template, PYTHONIOENCODING: "utf-8" };

  return execFileSync("python3", ["-c", CHUNK_SCRIPT], { env, encoding: "utf8" });
}

/** Mẫu golden của nhóm qc. */
export const QC_GOLDEN_CASES: GoldenCase[] = Object.entries(CHUNK_INPUTS).map(([name, input]) => ({
  name,
  run: () => runChunk(input),
}));
