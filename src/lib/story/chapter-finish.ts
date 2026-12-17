import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { textProvider } from "@/lib/ai";
import type { Chapter, OpeningGateState, Series } from "@/db/schema";
import { CHAPTER_SUMMARY_AI_JOB, CHAPTER_SUMMARY_AI_TIER } from "./constants/chapter-writing.constant";
import { WriteProgressStep } from "./enums/WriteProgressStep.enum";
import { isLifeStory } from "./life";
import { saveWritableChapter } from "./life-elder-hold";
import { ownerRewriteInstruction } from "./owner-feedback";
import { summaryPrompt, wordCount } from "./prompts";
import { previewOf, reportWriteProgress } from "./write-progress";

/** Final draft persistence and optional summary generation share one advancing source version. */
export interface FinishedChapterSave {
  /** Persisted source before final grading. */
  source: Chapter;
  /** Chapter used to build the summary prompt. */
  chapter: Chapter;
  /** Story configuration deciding summary behavior. */
  story: Series;
  /** Graded story content. */
  content: string;
  /** Final script gate. */
  openingGate: OpeningGateState | null;
  /** Graded opening style, when provided by the story gate. */
  openingStyle: Chapter["openingStyle"] | undefined;
}

/** Save a life draft before its optional summary so quota exhaustion retains the completed story. */
export async function saveFinishedChapter(finished: FinishedChapterSave): Promise<void> {
  const { source, chapter, story, content, openingGate } = finished;
  await reportWriteProgress(chapter.id, { step: WriteProgressStep.Saving, words: wordCount(content), preview: previewOf(content) });
  const ai = textProvider();
  const summaryRequest = { ...summaryPrompt(chapter, content), temperature: 0.3, tier: CHAPTER_SUMMARY_AI_TIER, job: CHAPTER_SUMMARY_AI_JOB };
  if (!isLifeStory(story)) {
    const summary = await ai.generateText(summaryRequest);
    const changes = { content, summary, status: "draft" as const, openingGate, updatedAt: new Date() };
    await saveWritableChapter({ source, changes });
    return;
  }

  const changes = { content, summary: "", status: "draft" as const, openingGate, openingStyle: finished.openingStyle, updatedAt: new Date() };
  const saved = await saveWritableChapter({ source, changes });

  if (openingGate) {
    return;
  }

  try {
    const summary = await ai.generateText(summaryRequest);
    await saveWritableChapter({ source: saved, changes: { summary, updatedAt: new Date() } });
  } catch (error) {
    if (ownerRewriteInstruction.getStore()?.draft || !(error instanceof QuotaExhaustedError)) {
      throw error;
    }
  }
}
