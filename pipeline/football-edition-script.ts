import { eq, max, sql } from "drizzle-orm";
import type { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { parseFootballEdition } from "@/lib/football/edition-record";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import { FOOTBALL_CHANNEL_KEY } from "@/lib/football/football-story";
import { ChapterStatus } from "@/lib/story/enums/ChapterStatus.enum";
import type { Dossier } from "@/lib/story/history-types";
import { newVideoFormat } from "@/lib/story/visual-format";
import { readFootballEpisode, type FootballEpisode } from "./football-edition-episode";
import { claimFence } from "./football-edition-sql";
import { lostClaimError, writeFootballEdition, type FootballClaim } from "./football-edition-store";

export type { FootballEpisode };

type Connection = ReturnType<typeof db>;

/** Kịch bản đã soát đạt của một khung. */
export interface FootballScript {
  claim: FootballClaim;
  title: string;
  outline: string;
  content: string;
  dossier: Dossier;
}

async function lockFootballSeries({ connection, seriesId }: { connection: Connection; seriesId: number }) {
  const [owner] = await connection.select({ genre: series.genre, channel: series.channel }).from(series).where(eq(series.id, seriesId)).for("no key update");
  if (owner?.channel !== FOOTBALL_CHANNEL_KEY) {
    throw new Error(`Bộ ${seriesId} không thuộc kênh bóng đá.`);
  }

  return owner;
}

async function lockFootballEdition({ connection, claim }: { connection: Connection; claim: FootballClaim }) {
  const fence = claimFence(claim);
  const rows = await connection.execute(sql`select value from app_settings where ${fence} for update`);
  const stored = rows[0]?.value;
  if (!stored) {
    throw lostClaimError(claim);
  }

  return parseFootballEdition({ key: claim.key, value: stored });
}

async function nextChapterNumber({ connection, seriesId }: { connection: Connection; seriesId: number }): Promise<number> {
  const [last] = await connection.select({ number: max(chapters.number) }).from(chapters).where(eq(chapters.seriesId, seriesId));

  return (last?.number ?? 0) + 1;
}

async function createEpisode({ connection, script }: { connection: Connection; script: FootballScript }): Promise<FootballEpisode> {
  const { claim, title, outline, content, dossier } = script;
  const { seriesId, key } = claim;
  const owner = await lockFootballSeries({ connection, seriesId });
  const record = await lockFootballEdition({ connection, claim });
  const { chapterId: existingChapter, videoId: existingVideo } = record;
  if (existingChapter && existingVideo) {
    return readFootballEpisode({ key, chapterId: existingChapter, videoId: existingVideo, connection });
  }

  const number = await nextChapterNumber({ connection, seriesId });
  const [chapter] = await connection
    .insert(chapters)
    .values({ seriesId, number, title, outline, content, dossier, status: ChapterStatus.Approved })
    .returning({ id: chapters.id });
  const chapterId = chapter.id;
  const visualFormat = newVideoFormat(owner);
  const [video] = await connection.insert(videos).values({ chapterId, visualFormat }).returning({ id: videos.id });
  const videoId = video.id;
  const patch = { status: FootballEditionStatus.SCRIPTED, chapterId, videoId, renderAttempts: 1 };
  await writeFootballEdition({ claim, patch, connection });

  return { chapterId, videoId };
}

/**
 * Tạo chương và video rồi ghi vào khung trong một giao dịch; job này dựng tiếp nên tính lượt dựng đầu. Khung đã có
 * kịch bản thì trả lại chương cũ.
 * @param script - quyền ghi và kịch bản
 * @returns chương và video của khung
 * @throws Error khi không còn quyền ghi, bộ không thuộc kênh bóng đá hoặc chương cũ đã bị xoá
 */
export function saveFootballScript(script: FootballScript): Promise<FootballEpisode> {
  return withReservedTransaction((connection) => createEpisode({ connection, script }));
}
