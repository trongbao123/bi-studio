import { LIFE_ELDER_REWRITE_DAILY_LIMIT, LIFE_ELDER_REWRITE_QUEUE_LOCK, LIFE_ELDER_REWRITE_PENDING_MESSAGE } from "@/lib/story/constants/life-elder-rewrite.constant";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type Chapter, type Series, type Video } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { proposeLifeElderProfile, type LifeElderProfile } from "@/lib/story/life-elder";


/** Read-only summary supported before the elder schema migration is installed. */
export interface LifeElderQueueItem {
  /** Primary video retained by an eventual owner approval. */
  videoId: number;
  /** Story identity. */
  chapterId: number;
  /** Unmodified source title. */
  title: string;
  /** Proposed classification without an AI call. */
  topicGroup: LifeElderProfile["topicGroup"];
}

/** Immutable generation input includes old video assets for recovery. */
export interface LifeElderRewriteSource {
  /** Chapter snapshot before staging. */
  chapter: Chapter;
  /** Owning series snapshot. */
  series: Series;
  /** Every original video of this chapter. */
  videos: Video[];
}

/** A slot already persisted before any generation call. */
export interface LifeElderRewriteReservation {
  /** Story identity. */
  chapterId: number;
  /** Untouched original records. */
  source: LifeElderRewriteSource;
  /** Exact database claim timestamp fences superseded workers. */
  claimToken: string;
}

/** Legacy commands may restrict generation to their explicitly requested videos. */
export interface LifeElderRewriteSelection {
  /** Omitted means the entire held queue. Empty means no requested videos. */
  videoIds?: readonly number[];
}

/** Existing publication state is authoritative, including sibling uploads. */
const eligibleSource = sql`c.id in (select chapter_id from videos where status in ('queued','held','ready'))
  and s.genre = 'Chuyện đời' and to_jsonb(c)->>'elder_profile' is null
  and not exists (select 1 from videos sibling where sibling.chapter_id=c.id and
    (sibling.status not in ('queued','held','ready') or sibling.youtube_video_id is not null
    or sibling.youtube_short_id is not null or sibling.upload_status in ('uploading','scheduled')))
  and not exists (select 1 from videos compilation where
    (compilation.youtube_video_id is not null or compilation.upload_status in ('uploading','scheduled'))
    and exists (select 1 from videos child where child.chapter_id=c.id
      and coalesce(compilation.meta->'compilation'->'videoIds','[]'::jsonb) @> jsonb_build_array(child.id)))`;

/** List candidates using only columns present before migration; never load secrets or call AI. */
export async function listLifeElderRewriteQueue(): Promise<LifeElderQueueItem[]> {
  const rows = await db().execute(sql`select c.id as "chapterId", c.title, c.outline, c.number,
    (select min(v.id) from videos v where v.chapter_id=c.id) as "videoId"
    from chapters c join series s on s.id=c.series_id where ${eligibleSource}
    and not exists (select 1 from videos v where v.chapter_id=c.id
      and v.meta->>'elderRewriteState' in ('awaiting_approval','approved')) order by c.id`);
  const queueItems = rows.map(toLifeElderQueueItem);

  return queueItems;
}


/** Convert existing source columns into the nonpersisting dry-run contract. */
function toLifeElderQueueItem(row: Record<string, unknown>): LifeElderQueueItem {
  const proposal = { title: String(row.title), outline: String(row.outline), number: Number(row.number) };
  const profile = proposeLifeElderProfile(proposal);
  const item = { videoId: Number(row.videoId), chapterId: Number(row.chapterId), title: String(row.title), topicGroup: profile.topicGroup };

  return item;
}

/** Back up and hold the entire eligible queue in one transaction before spending any token. */
export async function stageLifeElderRewriteQueue(): Promise<number> {
  return withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_REWRITE_QUEUE_LOCK})`);
    const rows = await connection.execute(sql`select c.id from chapters c join series s on s.id=c.series_id
      where ${eligibleSource} and not exists (select 1 from life_elder_rewrites q where q.chapter_id=c.id)
      order by c.id for update of c`);
    const staged: number[] = [];
    const stagedSeriesIds = new Set<number>();
    for (const row of rows) {
      const chapterId = Number(row.id);
      await connection.execute(sql`select id from videos where chapter_id=${chapterId} order by id for update`);
      const stillEligible = await connection.execute(sql`select c.id from chapters c join series s on s.id=c.series_id where c.id=${chapterId} and ${eligibleSource}`);
      if (!stillEligible.length) {
        continue;
      }

      const [chapter] = await connection.select().from(chapters).where(eq(chapters.id, chapterId));
      const [owner] = await connection.select().from(series).where(eq(series.id, chapter.seriesId));
      const siblings = await connection.select().from(videos).where(eq(videos.chapterId, chapterId)).orderBy(videos.id);
      const source: LifeElderRewriteSource = { chapter, series: owner, videos: siblings };
      await connection.insert(appSettings).values({ key: `life_elder_rewrite_backup:${chapterId}`, value: source }).onConflictDoNothing();
      await connection.update(chapters).set({ status: "draft", updatedAt: new Date() }).where(eq(chapters.id, chapterId));
      await connection.execute(sql`update videos set status='held',error=${LIFE_ELDER_REWRITE_PENDING_MESSAGE}, meta=coalesce(meta,'{}'::jsonb)||jsonb_build_object('slimRewriting',true,'elderRewriteState','pending') where chapter_id=${chapterId}`);
      await connection.execute(sql`insert into life_elder_rewrites (chapter_id,source,source_version)
        select id,${JSON.stringify(source)}::jsonb,jsonb_build_object('chapter',to_jsonb(chapters),'videos',
          (select jsonb_agg(to_jsonb(v)||jsonb_build_object('meta',v.meta-'elderRewriteState') order by v.id)
            from videos v where v.chapter_id=${chapterId})) from chapters where id=${chapterId}`);
      stagedSeriesIds.add(chapter.seriesId);
      staged.push(chapterId);
    }

    for (const seriesId of stagedSeriesIds) {
      await connection.update(series).set({ autoPublish: false }).where(eq(series.id, seriesId));
    }

    return staged.length;
  });
}

/** Reserve exactly one database-day slot; crashes and failures never refund it. */
export async function reserveLifeElderRewrite(selection: LifeElderRewriteSelection): Promise<LifeElderRewriteReservation | null> {
  return withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_REWRITE_QUEUE_LOCK})`);
    const requestedIds = selection.videoIds;
    if (requestedIds && !requestedIds.length) {
      return null;
    }

    const requestedValues = requestedIds?.map(id => sql`${id}`) ?? [];
    const requestedList = sql.join(requestedValues, sql`,`);
    const requested = requestedIds ? sql`and exists (select 1 from videos v where v.chapter_id=q.chapter_id and v.id in (${requestedList}))` : sql``;
    const candidates = await connection.execute(sql`select q.chapter_id, q.source from life_elder_rewrites q join chapters c on c.id=q.chapter_id
      where (q.state='pending' or (q.state='generating' and (q.claimed_at at time zone 'Asia/Ho_Chi_Minh')::date < (now() at time zone 'Asia/Ho_Chi_Minh')::date)) ${requested}
      and q.source_version->'chapter'=to_jsonb(c)
      and q.source_version->'videos'=(select jsonb_agg(to_jsonb(v)||jsonb_build_object('meta',v.meta-'elderRewriteState') order by v.id)
        from videos v where v.chapter_id=q.chapter_id)
      and not exists (select 1 from life_elder_rewrite_attempts a where a.chapter_id=q.chapter_id
        and a.rewrite_date=(now() at time zone 'Asia/Ho_Chi_Minh')::date)
      order by q.chapter_id limit 1 for update of q,c`);
    if (!candidates.length) {
      return null;
    }

    const candidate = candidates[0];
    const slots = await connection.execute(sql`insert into life_elder_rewrite_attempts (rewrite_date,slot,chapter_id)
      select (now() at time zone 'Asia/Ho_Chi_Minh')::date, candidate_slot, ${Number(candidate.chapter_id)}
      from generate_series(1,${LIFE_ELDER_REWRITE_DAILY_LIMIT}) candidate_slot
      where not exists (select 1 from life_elder_rewrite_attempts a where a.rewrite_date=(now() at time zone 'Asia/Ho_Chi_Minh')::date and a.slot=candidate_slot)
      order by candidate_slot limit 1 on conflict do nothing returning slot`);
    if (!slots.length) {
      return null;
    }

    const chapterId = Number(candidate.chapter_id);

    const claim = await connection.execute(sql`update life_elder_rewrites set state='generating', claimed_at=clock_timestamp() where chapter_id=${chapterId} returning claimed_at::text as token`);

    await connection.execute(sql`update videos set meta=meta||jsonb_build_object('elderRewriteState','generating') where chapter_id=${chapterId}`);
    const storedSource = candidate.source as unknown as LifeElderRewriteSource;
    const source = {
      ...storedSource,
      chapter: { ...storedSource.chapter, createdAt: new Date(String(storedSource.chapter.createdAt)), updatedAt: new Date(String(storedSource.chapter.updatedAt)) },
      series: { ...storedSource.series, createdAt: new Date(String(storedSource.series.createdAt)) },
    };

    return { chapterId, source, claimToken: String(claim[0].token) };
  });
}
