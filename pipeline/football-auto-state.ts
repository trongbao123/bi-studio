import { and, eq, isNull, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { videos } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { YOUTUBE_UPLOAD_UNRESERVED_STATUS } from "@/lib/constants/youtube-upload.constant";
import type { FootballEditionRecord } from "@/lib/football/edition-record";
import { writeFootballEdition, type FootballClaim } from "./football-edition-store";

/** Một lượt đang giữ khung cùng tín hiệu huỷ của nhịp tim. */
export interface FootballJob {
  /** Quyền ghi của khung. */
  claim: FootballClaim;
  /** Bị abort khi mất chỗ. */
  signal: AbortSignal;
}

interface EditionVideoWrite {
  claim: FootballClaim;
  edition: Partial<FootballEditionRecord>;
  video: PgUpdateSetSource<typeof videos>;
}

/**
 * Ghi khung và video của khung trong một giao dịch, chỉ khi job còn giữ khung; video đã đăng hay đang đăng thì giữ nguyên.
 * @param write - quyền ghi và thay đổi của hai bản ghi
 * @returns mã video của khung, null khi khung chưa có
 * @throws Error khi không còn quyền ghi
 */
export function settleEditionVideo({ claim, edition, video }: EditionVideoWrite): Promise<number | null> {
  return withReservedTransaction(async (connection) => {
    await writeFootballEdition({ claim, patch: edition, connection });
    const rows = await connection.execute(sql`select value->>'videoId' as video_id from app_settings where key = ${claim.key}`);
    const videoId = Number(rows[0]?.video_id);
    if (videoId) {
      const untouched = and(eq(videos.id, videoId), isNull(videos.youtubeVideoId), eq(videos.uploadStatus, YOUTUBE_UPLOAD_UNRESERVED_STATUS));
      const patch = { ...video, updatedAt: new Date() };
      await connection.update(videos).set(patch).where(untouched);
    }

    return videoId || null;
  });
}
