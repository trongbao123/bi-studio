import { QcPromptKey } from "../enums/QcPromptKey.enum";
import { text, type PromptSpec } from "./spec";

/** Loại và biến của từng khoá QC VLM. */
export const QC_PROMPT_SPECS: Record<QcPromptKey, PromptSpec> = {
  [QcPromptKey.RadioContext]: text(),
  [QcPromptKey.Chunk]: text("count", "step", "t0", "t1", "narration", "context"),
};
