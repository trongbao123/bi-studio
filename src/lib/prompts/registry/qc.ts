import { QcPromptKey } from "../enums/QcPromptKey.enum";
import { list, text, type PromptSpec } from "./spec";

/** Loại và biến của từng khoá QC VLM. */
export const QC_PROMPT_SPECS: Record<QcPromptKey, PromptSpec> = {
  [QcPromptKey.Chunk]: text("count", "step", "t0", "t1", "narration", "context"),
};
