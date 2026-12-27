import { eq, sql } from "drizzle-orm";
import { showsRenderProgress } from "@/app/videos/[id]/workbench/render-progress-view";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { usesRadioFormat } from "@/lib/story/visual-format";
import { listWebImages } from "@/lib/web-artist/queue";

const EXIT_REACHED = 0;

const EXIT_BLOCKED = 77;

const rows = await db()
  .select({
    id: videos.id, status: videos.status, visualFormat: videos.visualFormat, channel: series.channel, genre: series.genre,
    hasExport: sql<boolean>`${videos.assets} ? 'long.mp4'`,
  })
  .from(videos)
  .innerJoin(chapters, eq(chapters.id, videos.chapterId))
  .innerJoin(series, eq(series.id, chapters.seriesId));

const radio = rows.filter((row) => usesRadioFormat({ visualFormat: row.visualFormat, series: row }));
const reached: string[] = [];
for (const row of radio) {
  const hasArtQueue = (await listWebImages({ videoId: row.id })).length > 0;
  if (showsRenderProgress({ status: row.status, isRadio: true, hasArtQueue, hasExport: row.hasExport })) {
    reached.push(`#${row.id} ${row.status}`);
  }
}

console.log(`VIDEOS=${reached.join(", ") || "không có"}`);
console.log(`REACH_COUNT=${reached.length} TOTAL=${radio.length} SOURCE=prod-ro`);
if (reached.length === 0) {
  console.log(`BLOCKED: 0/${radio.length} video radio đang ở lượt dựng mở màn tiến độ`);
}

const exitCode = reached.length > 0 ? EXIT_REACHED : EXIT_BLOCKED;

process.exit(exitCode);
