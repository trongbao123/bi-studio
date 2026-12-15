import type { Chapter, Series } from "@/db/schema";
import { isLifeStory } from "./life";
import { isHistoryStory, isSensitiveTopic, wikiTitleOf } from "./history";
import { lifeOutlineDirectionIssues } from "./life-rotation";
import { lifeOutlineMotifSplit } from "./life-motif";
import { lockPromiseOutline } from "./life-promise";
import { lifeTitleProblems } from "./life-title";
import type { OutlineDraft } from "./prompts";

/** A proposed chapter before storage. */
type PlannedDraft = OutlineDraft["chapters"][number];

/** Inputs to the existing genre-specific selection policy. */
export interface SelectPlannedDraftsInput {
  /** Channel genre determines the existing content policy. */
  series: Series;
  /** AI proposals; original objects are not mutated. */
  drafts: PlannedDraft[];
  /** Recent titles and outlines used for repetition checks. */
  previous: Pick<Chapter, "title" | "outline">[];
}

/** Preserve current filtering and warnings before the service persists selected drafts. */
export function selectPlannedDrafts({ series, drafts, previous }: SelectPlannedDraftsInput): PlannedDraft[] {
  const previousOutlines = previous.map(chapter => chapter.outline);
  if (isLifeStory(series)) {
    const directionIssues = lifeOutlineDirectionIssues(drafts, previousOutlines);
    for (const issue of directionIssues) {
      console.warn(`⚠ Dàn ý lệch định hướng: ${issue}`);
    }
    const previousTitles = previous.map(chapter => chapter.title);
    for (const draft of drafts) {
      const problems = lifeTitleProblems(draft.title, previousTitles);
      if (problems.length) {
        console.warn(`⚠ Tiêu đề "${draft.title}": ${problems.join("; ")}`);
      }
    }
    const { kept, rejected } = lifeOutlineMotifSplit(drafts, previousOutlines);
    if (rejected.length) {
      console.log(`  loại ${rejected.length} dàn ý trùng mô-típ gần đây`);
    }
    const selected = kept.map(lockPlannedPromise);

    return selected;
  }
  if (!isHistoryStory(series)) {
    return drafts;
  }

  const retained = drafts.filter(hasEligibleHistorySource);
  if (retained.length < drafts.length) {
    console.log(`  loại ${drafts.length - retained.length} đề tài nhạy cảm/thiếu Wikipedia`);
  }

  return retained;
}

/** History requires a source and retains the existing sensitive-topic exclusion. */
function hasEligibleHistorySource(draft: PlannedDraft): boolean {
  const sensitive = isSensitiveTopic(`${draft.title}\n${draft.outline}`);
  const source = wikiTitleOf(draft.outline);
  const eligible = !sensitive && source !== null;

  return eligible;
}

/** Lock the title promise while preserving the proposal's structured metadata. */
function lockPlannedPromise(draft: PlannedDraft): PlannedDraft {
  const locked = lockPromiseOutline(draft);
  for (const warning of locked.warnings) {
    console.warn(`⚠ Lời hứa "${draft.title}": ${warning}`);
  }

  return { ...draft, outline: locked.outline };
}
