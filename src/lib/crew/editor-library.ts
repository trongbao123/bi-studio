import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { visibleChannelFilter } from "@/lib/channel-filter";

export const EDITOR_PAGE_SIZE = 24;
type EditorLibraryFilter = { channel: string | null; query: string; page: number };

/** List exported cuts with cover/status data, prioritizing projects with a timeline recorded for the current asset. */
export function exportsForChannel({ channel, query, page }: EditorLibraryFilter) {
  const assetId = sql<number>`${videos.assets}->'long.mp4'`;
  const savedTimeline = sql`coalesce(${appSettings.value}->'assetId' = ${assetId} and ${appSettings.value}->>'channel' = ${series.channel}, false)`;
  const search = query ? or(ilike(chapters.title, `%${query}%`), ilike(series.title, `%${query}%`)) : undefined;

  return db().select({
    id: videos.id, assetId, title: chapters.title, chapterNo: chapters.number, seriesTitle: series.title,
    assets: videos.assets, ytThumb: sql<string | null>`${videos.meta}->'yt'->>'thumb'`, durationSec: videos.durationSec,
    status: videos.status, youtubeVideoId: videos.youtubeVideoId, genre: series.genre, hasDraft: sql<boolean>`${savedTimeline}`,
  })
    .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId))
    .leftJoin(appSettings, eq(appSettings.key, sql`'edl_source:' || ${videos.id}::text`))
    .where(and(visibleChannelFilter(channel), sql`jsonb_typeof(${assetId}) = 'number' and ${assetId} > '0'::jsonb`, search))
    .orderBy(desc(savedTimeline), desc(videos.id)).offset((page - 1) * EDITOR_PAGE_SIZE).limit(EDITOR_PAGE_SIZE + 1);
}
