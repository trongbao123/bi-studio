import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series } from "@/db/schema";
import { loadSecrets } from "@/lib/secrets";
import { freshInsights, loadTrends, seoHints } from "@/lib/trends";
import { loadLifePublicationContext } from "../../../pipeline/prompts";
import { reviewedCopyOf } from "./candidate";
import type { WebTextMetadataSource } from "./replay";
import type { WebTextCandidate } from "./web-text.types";

/**
 * Cùng nguồn với lượt dựng, trừ từ khoá vidIQ của lượt render.
 * @param candidate - video
 * @returns đầu vào sinh metadata
 */
export async function loadMetadataSource(candidate: WebTextCandidate): Promise<WebTextMetadataSource> {
  await loadSecrets();
  const [row] = await db().select({ chapter: chapters, series }).from(chapters)
    .innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(chapters.id, candidate.chapterId));
  const reviewedCopy = reviewedCopyOf({ ...candidate, content: row.chapter.content });
  const context = await loadLifePublicationContext(candidate.channel);
  const trendData = await loadTrends(candidate.channel);
  const insights = freshInsights(trendData);
  const trends = seoHints(insights);

  return { series: row.series, chapter: row.chapter, trends, publication: { ...context, reviewedCopy } };
}
