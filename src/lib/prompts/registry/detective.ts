import { DetectivePromptKey } from "../enums/DetectivePromptKey.enum";
import { DetectivePromptVar as Var } from "../enums/DetectivePromptVar.enum";
import { optional, text, type PromptSpec } from "./spec";

const PLAIN = text();
const NAMES = text(Var.Words, Var.Script, Var.Feedback);
const CAST = text(Var.Cast, Var.Script, Var.Feedback);
const SCENES = text(Var.Vocabulary, Var.Cast, Var.Context, Var.Lines, Var.Feedback);
const COPY = text(Var.Sections, Var.Cast, Var.Vocabulary, Var.Script, Var.Feedback);
const COVER_REVIEW = text(Var.Answer, Var.Sections, Var.Script);

/** Loại và biến của khoá trinh thám; đều tuỳ chọn để thiếu chúng không chặn kênh khác. */
export const DETECTIVE_PROMPT_SPECS: Record<DetectivePromptKey, PromptSpec> = {
  [DetectivePromptKey.System]: optional(PLAIN),
  [DetectivePromptKey.Names]: optional(NAMES),
  [DetectivePromptKey.Cast]: optional(CAST),
  [DetectivePromptKey.Scenes]: optional(SCENES),
  [DetectivePromptKey.Copy]: optional(COPY),
  [DetectivePromptKey.CoverReview]: optional(COVER_REVIEW),
};
