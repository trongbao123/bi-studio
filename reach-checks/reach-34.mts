import { eq, or } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { DETECTIVE_CHANNEL_KEY, DETECTIVE_GENRE, isDetectiveStory } from "@/lib/detective/detective-story";
import { ChapterStatus } from "@/lib/story/enums/ChapterStatus.enum";

const EXIT_REACHED = 0;

const EXIT_BLOCKED = 77;

const isDetective = or(eq(series.channel, DETECTIVE_CHANNEL_KEY), eq(series.genre, DETECTIVE_GENRE));
const rows = await db()
  .select({ id: videos.id, chapterId: chapters.id, status: chapters.status, channel: series.channel, genre: series.genre })
  .from(videos)
  .innerJoin(chapters, eq(chapters.id, videos.chapterId))
  .innerJoin(series, eq(series.id, chapters.seriesId))
  .where(isDetective);

const reached = rows.filter((row) => row.status === ChapterStatus.Approved && isDetectiveStory(row));
const listed = reached.map(({ id, chapterId }) => `#${id} chương ${chapterId}`).join(", ");

console.log(`VIDEOS=${listed || "không có"}`);
console.log(`REACH_COUNT=${reached.length} TOTAL=${rows.length} SOURCE=prod-ro`);

const exitCode = reached.length > 0 ? EXIT_REACHED : EXIT_BLOCKED;

process.exit(exitCode);
