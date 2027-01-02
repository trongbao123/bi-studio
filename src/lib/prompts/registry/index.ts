import type { TrueLifePromptKey } from "../enums/TrueLifePromptKey.enum";
import { TRUE_LIFE_PROMPT_SPECS } from "./true-life";
import type { CrewPromptKey } from "../enums/CrewPromptKey.enum";
import type { FootballPromptKey } from "../enums/FootballPromptKey.enum";
import type { DetectivePromptKey } from "../enums/DetectivePromptKey.enum";
import { DETECTIVE_PROMPT_SPECS } from "./detective";
import { FOOTBALL_PROMPT_SPECS } from "./football";
import type { LifePromptKey } from "../enums/LifePromptKey.enum";
import type { PipelinePromptKey } from "../enums/PipelinePromptKey.enum";
import type { QcPromptKey } from "../enums/QcPromptKey.enum";
import type { StoryPromptKey } from "../enums/StoryPromptKey.enum";
import { CREW_PROMPT_SPECS } from "./crew";
import { LIFE_PROMPT_SPECS } from "./life";
import { PIPELINE_PROMPT_SPECS } from "./pipeline";
import { QC_PROMPT_SPECS } from "./qc";
import type { PromptSpec } from "./spec";
import { STORY_PROMPT_SPECS } from "./story";

/** Mọi khoá prompt hợp lệ trong code, gom từ các nhóm. */
export type PromptKey = LifePromptKey | StoryPromptKey | PipelinePromptKey | CrewPromptKey | QcPromptKey | FootballPromptKey | DetectivePromptKey | TrueLifePromptKey;

/** Registry tĩnh: chỉ TÊN khoá, loại, biến. Nội dung nằm ở DB private. */
export const PROMPT_KEYS: Readonly<Record<string, PromptSpec>> = {
  ...LIFE_PROMPT_SPECS,
  ...STORY_PROMPT_SPECS,
  ...PIPELINE_PROMPT_SPECS,
  ...CREW_PROMPT_SPECS,
  ...QC_PROMPT_SPECS,
  ...FOOTBALL_PROMPT_SPECS,
  ...DETECTIVE_PROMPT_SPECS,
  ...TRUE_LIFE_PROMPT_SPECS,
};
