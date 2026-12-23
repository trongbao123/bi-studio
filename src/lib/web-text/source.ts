import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series } from "@/db/schema";
import { loadSecrets } from "@/lib/secrets";
import { freshInsights, loadTrends, seoHints } from "@/lib/trends";
import { loadLifePublicationContext } from "../../../pipeline/prompts";
import { reviewedCopyOf } from "./candidate";
import { replayMetadata, type WebTextMetadataSource } from "./replay";
import type { WebTextCandidate, WebTextReplay } from "./web-text.types";

/**
 * Cùng nguồn với lượt dựng, trừ từ khoá vidIQ của lượt render.
 * @param candidate - video
 * @returns đầu vào sinh metadata
 */
async function loadMetadataSource(candidate: WebTextCandidate): Promise<WebTextMetadataSource> {
  await loadSecrets();
  const [row] = await db().select({ chapter: chapters, series }).from(chapters)
    .innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(chapters.id, candidate.chapterId));
  const reviewedCopy = reviewedCopyOf(candidate);
  const context = await loadLifePublicationContext(candidate.channel);
  const trendData = await loadTrends(candidate.channel);
  const insights = freshInsights(trendData);
  const trends = seoHints(insights);

  return { series: row.series, chapter: row.chapter, trends, publication: { ...context, reviewedCopy } };
}

/**
 * @param candidate - video
 * @param answers - câu trả lời đã lưu
 * @returns bước còn thiếu, hoặc metadata
 */
export async function replayCandidate(candidate: WebTextCandidate, answers: readonly unknown[]): Promise<WebTextReplay> {
  const source = await loadMetadataSource(candidate);

  return replayMetadata(source, answers);
}
