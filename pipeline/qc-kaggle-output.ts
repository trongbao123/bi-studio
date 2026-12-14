// Hợp đồng dữ liệu giữa pipeline và kernel `kaggle/qcvlm/run.py`: dựng `jobs.json` gửi đi, kiểm `results.json` nhận về.
import { QC_CRITERIA, type QcCriterion, type QcIssue, type QcWindowVerdict } from "@/lib/crew/qc-types";
import type { QcWindow } from "@/lib/ai/gemini-video";
import type { Cue } from "./text";
import { QcPromptKey } from "@/lib/prompts/enums/QcPromptKey.enum";
import { QC_PROMPT_SPECS } from "@/lib/prompts/registry/qc";
import { promptText } from "@/lib/prompts/store";

export const QC_ENGINE_NAME = "kaggle-vlm";
/** Tăng khi đổi model/prompt/cách chấm của kernel — vô hiệu cache cửa sổ chấm bằng engine Kaggle. */
export const QC_KAGGLE_VERSION = 1;
export const QC_VLM_MODEL = "Qwen/Qwen3-VL-8B-Instruct";
export const QC_ASR_MODEL = "large-v3-turbo";
/** Giây giữa hai khung hình đưa cho VLM, và số khung mỗi lượt hỏi VLM. */
export const QC_FRAME_STEP_SECONDS = 3;
export const QC_CHUNK_FRAMES = 8;

const SCORE_MIN = 0;
const SCORE_MAX = 100;
const CRITERIA_SET = new Set<string>(QC_CRITERIA);

/** Cửa sổ gửi lên kernel: id file + lời kể (cue) tính theo giây TRONG cửa sổ. */
export type QcJobWindow = QcWindow & { id: string; file: string; context: string; cues: Cue[] };

/** Id cửa sổ trong dataset/kernel: `w<chỉ số>` — cũng là tên file proxy `w<chỉ số>.mp4`. */
export function windowId(index: number): string {
  return `w${index}`;
}

/** Cue của `file` cắt về cửa sổ, đổi sang giây tương đối đầu cửa sổ (kernel không biết mốc tuyệt đối). */
export function cuesInWindow(cues: Cue[], window: QcWindow): Cue[] {
  return cues
    .filter((cue) => cue.end > window.from && cue.start < window.to)
    .map((cue) => ({ ...cue, start: Math.max(cue.start - window.from, 0), end: Math.min(cue.end - window.from, window.to - window.from) }));
}

/**
 * Template `qc.chunk` CHƯA render: mỗi biến được truyền lại đúng dạng `{{tên}}` nên chuỗi trả về còn nguyên chỗ trống
 * cho kernel tự điền (kernel không có DB; template đi theo dataset private).
 */
export function qcChunkTemplate(): string {
  const names = QC_PROMPT_SPECS[QcPromptKey.Chunk].vars;
  const entries = names.map(name => [name, `{{${name}}}`]);
  const placeholders = Object.fromEntries(entries);
  const template = promptText(QcPromptKey.Chunk, placeholders);

  return template;
}

/** `jobs.json` cho kernel: model, nhịp lấy khung hình, template prompt và danh sách cửa sổ (đúng hợp đồng đầu file `kaggle/qcvlm/run.py`). */
export function buildJobsJson(windows: QcJobWindow[]): string {
  const prompts = { [QcPromptKey.Chunk]: qcChunkTemplate() };

  return JSON.stringify({ vlm: QC_VLM_MODEL, asr: QC_ASR_MODEL, frameStep: QC_FRAME_STEP_SECONDS, chunkFrames: QC_CHUNK_FRAMES, prompts, windows });
}

type RawScores = Record<string, unknown>;

function scoreOf(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`điểm QC không hợp lệ: ${String(value)}`);
  return Math.min(SCORE_MAX, Math.max(SCORE_MIN, Math.round(value)));
}

function issueOf(raw: Record<string, unknown>, window: QcWindow): QcIssue | null {
  const { at, until, criterion, severity, note, suggestion } = raw;
  if (typeof at !== "number" || typeof until !== "number" || typeof criterion !== "string" || !CRITERIA_SET.has(criterion)) return null;
  if (typeof note !== "string" || !note.trim() || typeof suggestion !== "string" || !suggestion.trim()) return null;
  const length = window.to - window.from;
  const from = Math.min(Math.max(at, 0), length);
  const to = Math.min(Math.max(until, from), length);
  if (to <= from) return null;
  return { at: window.from + from, until: window.from + to, criterion: criterion as QcCriterion, severity: severity === "major" ? "major" : "minor", note: note.trim(), suggestion: suggestion.trim() };
}

/** Một cửa sổ trong `results.json` → verdict theo giây TUYỆT ĐỐI của video; sai hình dạng ném lỗi (cửa sổ coi như chưa chấm). */
export function verdictFromKernel(raw: unknown, window: QcWindow): QcWindowVerdict {
  if (typeof raw !== "object" || raw === null) throw new Error("kết quả cửa sổ không phải object");
  const { scores, issues } = raw as { scores?: RawScores; issues?: unknown };
  if (typeof scores !== "object" || scores === null || !Array.isArray(issues)) throw new Error("kết quả cửa sổ thiếu scores/issues");
  const parsed = {} as Record<QcCriterion, number | null>;
  for (const criterion of QC_CRITERIA) parsed[criterion] = scoreOf(scores[criterion]);
  const kept = issues.flatMap((item) => (typeof item === "object" && item !== null ? [issueOf(item as Record<string, unknown>, window)] : [])).filter((issue): issue is QcIssue => issue !== null);
  return { scores: parsed, issues: kept };
}

/** `results.json` → verdict theo id cửa sổ; cửa sổ thiếu hoặc hỏng không có trong Map (caller coi là lỗi từng cửa sổ). */
export function verdictsFromResults(raw: unknown, windows: Map<string, QcWindow>): Map<string, QcWindowVerdict> {
  const entries = typeof raw === "object" && raw !== null ? (raw as { windows?: unknown }).windows : undefined;
  if (!Array.isArray(entries)) throw new Error("results.json thiếu windows");
  const verdicts = new Map<string, QcWindowVerdict>();
  for (const entry of entries) {
    const id = (entry as { id?: unknown })?.id;
    const window = typeof id === "string" ? windows.get(id) : undefined;
    if (!window) continue;
    try {
      verdicts.set(id as string, verdictFromKernel(entry, window));
    } catch (error) {
      console.warn(`QC Kaggle: bỏ cửa sổ ${id}: ${error instanceof Error ? error.message : error}`);
    }
  }
  return verdicts;
}
