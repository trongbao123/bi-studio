import { eq, sql } from "drizzle-orm";
import { chapters } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { rememberNewStoryTarget } from "./life-target";
import { LIFE_ELDER_ASSET_LOCK_NAMESPACE, LIFE_ELDER_REWRITE_APPROVED_CHAPTER_STATUS, LIFE_ELDER_REWRITE_QUEUE_LOCK } from "./constants/life-elder-rewrite.constant";

/** Owner-authored draft values after form normalization. */
export interface OwnerChapterDraft {
  /** Chapter being edited. */
  chapterId: number;
  /** Owner-selected title. */
  title: string;
  /** Owner-selected outline. */
  outline: string;
  /** Normalized story content. */
  content: string;
}

/** Chủ kênh lưu tay: chương đang trống là truyện mới nên ghi mục tiêu số từ trước khi lưu. */
export async function saveTypedChapterDraft(draft: OwnerChapterDraft): Promise<void> {
  await rememberNewStoryTarget(draft.chapterId);
  await saveOwnerChapterDraft(draft);
}

/** Owner edits revoke the earlier replacement before making the changed source visible. */
export async function saveOwnerChapterDraft(draft: OwnerChapterDraft): Promise<void> {
  await withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_REWRITE_QUEUE_LOCK})`);
    await connection.execute(sql`select id from chapters where id=${draft.chapterId} for update`);
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_ASSET_LOCK_NAMESPACE},${draft.chapterId}::integer)`);
    const [chapter] = await connection.select({ status: chapters.status }).from(chapters).where(eq(chapters.id, draft.chapterId));
    if (!chapter) {
      throw new Error("Không tìm thấy chương.");
    }

    if (chapter.status === LIFE_ELDER_REWRITE_APPROVED_CHAPTER_STATUS) {
      throw new Error("Chương đã duyệt — bỏ duyệt trước khi sửa.");
    }

    await connection.update(chapters).set({ title: draft.title, outline: draft.outline, content: draft.content,
      openingStyle: sql`case when replace(${chapters.content}, chr(13) || chr(10), chr(10)) = ${draft.content} then ${chapters.openingStyle} else null end`,
      openingGate: null, updatedAt: new Date(),
    }).where(eq(chapters.id, draft.chapterId));
    await connection.execute(sql`update life_elder_rewrites set source_version=source_version||jsonb_build_object('revokedReplacementVideoIds',
      coalesce(source_version->'revokedReplacementVideoIds','[]'::jsonb)||jsonb_build_array(source_version->'replacementVideoId'))
      where chapter_id=${draft.chapterId} and source_version ? 'replacementVideoId'
      and not coalesce(source_version->'revokedReplacementVideoIds','[]'::jsonb) @> jsonb_build_array(source_version->'replacementVideoId')`);
    await connection.execute(sql`update videos v set status='held',meta=coalesce(v.meta,'{}'::jsonb)||jsonb_build_object('slimRewriting',true,'elderRewriteState','superseded')
      from life_elder_rewrites q where q.chapter_id=${draft.chapterId} and v.id::text=q.source_version->>'replacementVideoId'`);
  });
}

/** Revoke the current replacement in the same transaction that returns a chapter to draft. */
export async function unapproveChapter(chapterId: number): Promise<void> {
  await withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_REWRITE_QUEUE_LOCK})`);
    await connection.execute(sql`select id from chapters where id=${chapterId} for update`);
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_ASSET_LOCK_NAMESPACE},${chapterId}::integer)`);
    await connection.execute(sql`update chapters set status=(case when content<>'' then 'draft' else 'outline' end)::chapter_status,updated_at=clock_timestamp() where id=${chapterId}`);
    await connection.execute(sql`update life_elder_rewrites set source_version=source_version||jsonb_build_object('revokedReplacementVideoIds',
      coalesce(source_version->'revokedReplacementVideoIds','[]'::jsonb)||jsonb_build_array(source_version->'replacementVideoId'))
      where chapter_id=${chapterId} and source_version ? 'replacementVideoId'
      and not coalesce(source_version->'revokedReplacementVideoIds','[]'::jsonb) @> jsonb_build_array(source_version->'replacementVideoId')`);
    await connection.execute(sql`update videos v set status='held',meta=coalesce(v.meta,'{}'::jsonb)||jsonb_build_object('slimRewriting',true,'elderRewriteState','superseded')
      from life_elder_rewrites q where q.chapter_id=${chapterId} and v.id::text=q.source_version->>'replacementVideoId'`);
  });
}
