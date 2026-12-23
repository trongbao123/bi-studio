import { FootballPromptKey } from "../enums/FootballPromptKey.enum";
import { FootballPromptVar as Var } from "../enums/FootballPromptVar.enum";
import { nonEmptyList, optional, text, type PromptSpec } from "./spec";

const PLAIN = text();
const EDITORIAL = text(Var.Edition, Var.Date, Var.Stories, Var.Feedback);
const WRITER = text(Var.Date, Var.Emphasis, Var.MinWords, Var.MaxWords, Var.Rundown, Var.Sources, Var.Results, Var.Fixtures, Var.Feedback);
const SEGMENT = text(Var.Sources, Var.Results, Var.Fixtures, Var.Current, Var.Feedback);
const FACT_CHECK = text(Var.Dossier, Var.Script);
const BANNED = nonEmptyList();

/** Loại và biến của khoá bóng đá; đều tuỳ chọn để thiếu chúng không chặn kênh khác. */
export const FOOTBALL_PROMPT_SPECS: Record<FootballPromptKey, PromptSpec> = {
  [FootballPromptKey.EditorialSystem]: optional(PLAIN),
  [FootballPromptKey.EditorialPrompt]: optional(EDITORIAL),
  [FootballPromptKey.WriterSystem]: optional(PLAIN),
  [FootballPromptKey.WriterPrompt]: optional(WRITER),
  [FootballPromptKey.SegmentPrompt]: optional(SEGMENT),
  [FootballPromptKey.EmphasisMorning]: optional(PLAIN),
  [FootballPromptKey.EmphasisEvening]: optional(PLAIN),
  [FootballPromptKey.FactCheckSystem]: optional(PLAIN),
  [FootballPromptKey.FactCheckPrompt]: optional(FACT_CHECK),
  [FootballPromptKey.BannedMentions]: optional(BANNED),
};
