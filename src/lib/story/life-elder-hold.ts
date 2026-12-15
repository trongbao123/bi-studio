import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Automatic writing and approval must not mutate any chapter held by the elder rewrite queue. */
export async function hasLifeElderRewriteHold(chapterId: number): Promise<boolean> {
  const held = await db().execute(sql`select 1 from videos where chapter_id=${chapterId}
    and meta->>'slimRewriting'='true' and meta->>'elderRewriteState' in ('pending','generating','awaiting_approval') limit 1`);
  return held.length > 0;
}

/** Reject premature owner approval while an elder candidate is still pending or generating. */
export async function validateLifeElderOwnerApproval(chapterId: number): Promise<void> {
  const incomplete = await db().execute(sql`select 1 from videos where chapter_id=${chapterId}
    and meta->>'elderRewriteState' in ('pending','generating') limit 1`);
  if (incomplete.length) {
    throw new Error("Truyện chưa viết lại xong theo ngách tuổi già; chưa thể duyệt dựng.");
  }
}

/** Preserve held source records against automatic writer and regrade entry points. */
export async function assertLifeElderSourceWritable(chapterId: number): Promise<void> {
  const held = await hasLifeElderRewriteHold(chapterId);
  if (held) {
    throw new Error(`Truyện #${chapterId} đang chờ viết lại hoặc chờ chủ kênh duyệt bản tuổi già.`);
  }
}
