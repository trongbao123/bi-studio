import { TrueLifePromptKey } from "../enums/TrueLifePromptKey.enum";
import { TrueLifePromptVar as Var } from "../enums/TrueLifePromptVar.enum";
import { optional, text, type PromptSpec } from "./spec";

const PLAIN = text();

const PLAN = text(Var.Story, Var.Source, Var.Feedback);

const WRITE = text(Var.Story, Var.Plan, Var.Source, Var.Context, Var.Lines, Var.Feedback);

const SCRIPT_REVIEW = text(Var.Story, Var.Plan, Var.Source, Var.Script);

const FINAL_REVIEW = text(Var.Story, Var.Plan, Var.Script);

/** Loại và biến của khoá chuyện thật; đều tuỳ chọn để thiếu chúng không chặn kênh khác. */
export const TRUE_LIFE_PROMPT_SPECS: Record<TrueLifePromptKey, PromptSpec> = {
  [TrueLifePromptKey.System]: optional(PLAIN),
  [TrueLifePromptKey.Plan]: optional(PLAN),
  [TrueLifePromptKey.Write]: optional(WRITE),
  [TrueLifePromptKey.ScriptReview]: optional(SCRIPT_REVIEW),
  [TrueLifePromptKey.FinalReview]: optional(FINAL_REVIEW),
};
