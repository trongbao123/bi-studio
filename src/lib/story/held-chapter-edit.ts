import { eq, sql } from "drizzle-orm";
import { chapters, series, videos } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { LIFE_ELDER_UNCLAIMED_STATUS, LIFE_ELDER_ASSET_LOCK_NAMESPACE, LIFE_ELDER_REWRITE_QUEUE_LOCK } from "./constants/life-elder-rewrite.constant";
import { OWNER_REWRITE_LEASE_MINUTES, OWNER_REWRITE_LOCK_NAMESPACE } from "./constants/owner-feedback.constant";
import { heldChapterVersion, renderBlockingIssues } from "./held-chapter";
import { LIFE_GENRE } from "./life";

/** Only the sole, unproduced video may reuse its ID after a source edit. */
export const editableHeldChapter = sql<boolean>`(
  ${series.genre} = ${LIFE_GENRE} and ${chapters.status} = 'approved' and ${chapters.elderProfile} is not null
  and ${videos.status} = 'held' and ${videos.uploadStatus} = 'none' and ${videos.assets} = '{}'::jsonb
  and ${videos.youtubeVideoId} is null and ${videos.youtubeShortId} is null
  and ${videos.meta}->'compilation' is null and ${videos.meta}->'shortClip' is null
  and ${videos.meta}->>'slimRewriting' is distinct from 'true'
  and not exists (select 1 from videos sibling where sibling.chapter_id = ${chapters.id} and sibling.id <> ${videos.id})
  and not exists (select 1 from life_elder_rewrites q where q.chapter_id = ${chapters.id})
  and not exists (select 1 from app_settings where key = 'ownerRewriteClaim:' || ${chapters.id}::text and updated_at >= now() - make_interval(mins => ${OWNER_REWRITE_LEASE_MINUTES}::integer))
)`;

/** Approved script edit submitted by the owner. */
export interface HeldChapterEdit {
  /** Chapter locked for this submission. */
  chapterId: number;
  /** Held video to reuse. */
  videoId: number;
  /** Revision read before editing. */
  version: string;
  /** Submitted script. */
  content: string;
  /** Explicit owner consent for this submission. */
  acceptEditorialWarnings: boolean;
}

/** Commit the approved text and its queued render together, after rechecking the source under lock.
 * @param edit - Owner submission
 */
export async function queueHeldChapterEdit(edit: HeldChapterEdit): Promise<void> {
  if (!edit.content.trim()) throw new Error("Nội dung chương không được để trống.");

  await withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_REWRITE_QUEUE_LOCK})`);
    await connection.execute(sql`select id from chapters where id=${edit.chapterId} for update`);
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_ASSET_LOCK_NAMESPACE},${edit.chapterId}::integer)`);
    const busy = await connection.execute(sql`select 1 where not pg_try_advisory_xact_lock(${OWNER_REWRITE_LOCK_NAMESPACE}::integer,${edit.chapterId}::integer)`);
    if (busy.length) throw new Error("AI đang viết lại chương này.");

    const [row] = await connection.select({ source: chapters, editable: editableHeldChapter })
      .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId))
      .where(eq(videos.id, edit.videoId)).for("update", { of: videos });
    const current = row?.editable && row.source.id === edit.chapterId && heldChapterVersion(row.source, edit.videoId) === edit.version;
    if (!current) {
      throw new Error("Chương hoặc video đã thay đổi. Tải lại trang trước khi sửa tiếp.");
    }

    const changed = row.source.content !== edit.content;
    const resetOpening = changed ? { openingGate: null, openingStyle: null } : {};
    const [saved] = await connection.update(chapters).set({
      content: edit.content, updatedAt: new Date(),
      ...resetOpening,
    }).where(eq(chapters.id, edit.chapterId)).returning();
    const heldRevision = heldChapterVersion(saved, edit.videoId);
    const acceptedVersion = edit.acceptEditorialWarnings ? heldRevision : undefined;
    const blockers = renderBlockingIssues(saved, edit.videoId, acceptedVersion);
    if (blockers.length) throw new Error(blockers.join(" "));

    const patch = JSON.stringify({ voiceFailStreak: 0, heldRevision, editorialApproval: acceptedVersion });
    const meta = sql`(coalesce(${videos.meta}, '{}'::jsonb) - 'qcReturn' - 'editorialApproval') || ${patch}::jsonb`;
    await connection.update(videos).set({
      status: LIFE_ELDER_UNCLAIMED_STATUS, meta, error: null, qc: null, updatedAt: new Date(),
    }).where(eq(videos.id, edit.videoId));
  });
}
