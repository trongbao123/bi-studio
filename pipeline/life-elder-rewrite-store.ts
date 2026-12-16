import { LIFE_ELDER_ASSET_LOCK_NAMESPACE, LIFE_ELDER_REWRITE_WORKER_LOCK, LIFE_ELDER_REWRITE_DAILY_LIMIT, LIFE_ELDER_REWRITE_QUEUE_LOCK, LIFE_ELDER_REWRITE_PENDING_MESSAGE, LIFE_ELDER_REWRITE_DRAFT_CHAPTER_STATUS } from "@/lib/story/constants/life-elder-rewrite.constant";
import { LifeElderRewriteRecoverySource } from "@/lib/story/enums/LifeElderRewriteRecoverySource.enum";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type Chapter, type LifeElderAttemptFailure, type Series, type Video } from "@/db/schema";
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

/** Generation source is explicitly replaceable by recovery; app_settings retains the immutable original. */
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
  /** Vietnam day on which the allocator charged the attempt. */
  rewriteDate: string;
  /** Slot allocated under the daily limit. */
  slot: number;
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
  and not exists (select 1 from published_compilation_chapters member where member.chapter_id=c.id)`;

/** Expand published compilation membership once per query rather than once per source chapter. */
const publishedCompilationChapters = sql`with published_compilation_chapters as materialized (
  select distinct child.chapter_id from videos compilation
  cross join lateral jsonb_array_elements(case
    when jsonb_typeof(compilation.meta->'compilation'->'videoIds')='array'
    then compilation.meta->'compilation'->'videoIds' else '[]'::jsonb end) member(video_id)
  join videos child on to_jsonb(child.id)=member.video_id
  where compilation.youtube_video_id is not null or compilation.upload_status in ('uploading','scheduled'))`;

/** Keep explicit legacy IDs scoped before any staging side effect. */
function selectRequestedChapter(selection: LifeElderRewriteSelection) {
  const requestedIds = selection.videoIds;
  if (!requestedIds) {
    return sql``;
  }
  if (!requestedIds.length) {
    return sql`and false`;
  }

  const requestedValues = requestedIds.map(id => sql`${id}`);
  const requestedList = sql.join(requestedValues, sql`,`);

  return sql`and exists (select 1 from videos requested where requested.chapter_id=c.id and requested.id in (${requestedList}))`;
}

/** List candidates using only columns present before migration; never load secrets or call AI. */
export async function listLifeElderRewriteQueue(connection = db()): Promise<LifeElderQueueItem[]> {
  const rows = await connection.execute(sql`select * from (${publishedCompilationChapters} select c.id as "chapterId", c.title, c.outline, c.number,
    (select min(v.id) from videos v where v.chapter_id=c.id) as "videoId"
    from chapters c join series s on s.id=c.series_id where ${eligibleSource}
    and not exists (select 1 from videos v where v.chapter_id=c.id
      and v.meta->>'elderRewriteState' in ('awaiting_approval','approved'))) candidates order by candidates."chapterId"`);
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

/** Back up and hold the selected eligible sources before spending any AI token. */
export async function stageLifeElderRewriteQueue(selection: LifeElderRewriteSelection = {}): Promise<number> {
  return withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_REWRITE_QUEUE_LOCK})`);
    const requested = selectRequestedChapter(selection);
    const rows = await connection.execute(sql`${publishedCompilationChapters} select c.id from chapters c join series s on s.id=c.series_id
      where ${eligibleSource} ${requested} and not exists (select 1 from life_elder_rewrites q where q.chapter_id=c.id)
      order by c.id for update of c`);
    const lockedIds: number[] = [];
    for (const row of rows) {
      const chapterId = Number(row.id);
      const [lease] = await connection.execute(sql`select pg_try_advisory_xact_lock(${LIFE_ELDER_ASSET_LOCK_NAMESPACE},${chapterId}) as acquired`);
      if (lease.acquired) {
        lockedIds.push(chapterId);
      }
    }
    if (!lockedIds.length) {
      return 0;
    }

    const lockedValues = lockedIds.map(id => sql`${id}`);
    const lockedList = sql.join(lockedValues, sql`,`);
    await connection.execute(sql`select id from videos where chapter_id in (${lockedList}) order by id for update`);
    const eligibleRows = await connection.execute(sql`${publishedCompilationChapters} select c.id from chapters c join series s on s.id=c.series_id
      where c.id in (${lockedList}) and ${eligibleSource} order by c.id`);
    const staged: number[] = [];
    const stagedSeriesIds = new Set<number>();
    for (const row of eligibleRows) {
      const chapterId = Number(row.id);

      const [chapter] = await connection.select().from(chapters).where(eq(chapters.id, chapterId));
      const [owner] = await connection.select().from(series).where(eq(series.id, chapter.seriesId));
      const siblings = await connection.select().from(videos).where(eq(videos.chapterId, chapterId)).orderBy(videos.id);
      const source: LifeElderRewriteSource = { chapter, series: owner, videos: siblings };
      await connection.insert(appSettings).values({ key: `life_elder_rewrite_backup:${chapterId}`, value: source }).onConflictDoNothing();
      await connection.update(chapters).set({ status: LIFE_ELDER_REWRITE_DRAFT_CHAPTER_STATUS, updatedAt: new Date() }).where(eq(chapters.id, chapterId));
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

/** Worker transaction retains only an advisory lock while AI runs; allocation commits separately. */
export async function withLifeElderRewriteWorker<T>(input: {
  /** Legacy selection remains scoped through every reservation. */
  selection: LifeElderRewriteSelection;
  /** A busy worker returns null without starting another AI call. */
  work: (reserveNext: () => Promise<LifeElderRewriteReservation | null>) => Promise<T>;
}): Promise<T | null> {
  return withReservedTransaction(async worker => {
    const [lease] = await worker.execute(sql`select pg_try_advisory_xact_lock(${LIFE_ELDER_REWRITE_WORKER_LOCK}) as acquired`);
    if (!lease.acquired) {
      return null;
    }

    const reserveNext = () => allocateLifeElderRewrite(input.selection);
    const result = await input.work(reserveNext);

    return result;
  });
}

/** A standalone reservation represents a disconnected worker once the call returns. */
export async function reserveLifeElderRewrite(selection: LifeElderRewriteSelection): Promise<LifeElderRewriteReservation | null> {
  const reservation = await withLifeElderRewriteWorker({ selection, work: reserveNext => reserveNext() });

  return reservation;
}

/** Reserve one immutable wall-clock Vietnam day slot after acquiring the queue lock. */
async function allocateLifeElderRewrite(selection: LifeElderRewriteSelection): Promise<LifeElderRewriteReservation | null> {
  return withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_REWRITE_QUEUE_LOCK})`);
    const [clock] = await connection.execute(sql`select (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date::text as day`);
    const rewriteDate = String(clock.day);
    const requested = selectRequestedChapter(selection);
    await connection.execute(sql`update life_elder_rewrites q set state='conflict' from chapters c
      where c.id=q.chapter_id and q.state in ('pending','failed','generating') ${requested}
      and (q.source_version->'chapter' is distinct from to_jsonb(c)
        or q.source_version->'videos' is distinct from (select jsonb_agg(to_jsonb(v)||jsonb_build_object('meta',v.meta-'elderRewriteState') order by v.id) from videos v where v.chapter_id=q.chapter_id))`);
    await connection.execute(sql`update videos v set meta=coalesce(v.meta,'{}'::jsonb)||jsonb_build_object('elderRewriteState','conflict')
      from life_elder_rewrites q, chapters c where v.chapter_id=q.chapter_id and c.id=q.chapter_id and q.state='conflict' ${requested}
      and v.meta->>'elderRewriteState' is distinct from 'conflict'`);
    const candidates = await connection.execute(sql`select q.chapter_id, q.source from life_elder_rewrites q join chapters c on c.id=q.chapter_id
      where q.state in ('pending','failed','generating') ${requested}
      and q.source_version->'chapter'=to_jsonb(c)
      and q.source_version->'videos'=(select jsonb_agg(to_jsonb(v)||jsonb_build_object('meta',v.meta-'elderRewriteState') order by v.id)
        from videos v where v.chapter_id=q.chapter_id)
      and not exists (select 1 from life_elder_rewrite_attempts a where a.chapter_id=q.chapter_id and a.rewrite_date=${rewriteDate}::date)
      order by (select max(a.created_at) from life_elder_rewrite_attempts a where a.chapter_id=q.chapter_id) nulls first, q.chapter_id
      limit 1 for update of q,c`);
    if (!candidates.length) {
      return null;
    }

    const candidate = candidates[0];
    const slots = await connection.execute(sql`insert into life_elder_rewrite_attempts (rewrite_date,slot,chapter_id)
      select ${rewriteDate}::date, candidate_slot, ${Number(candidate.chapter_id)}
      from generate_series(1,${LIFE_ELDER_REWRITE_DAILY_LIMIT}) candidate_slot
      where not exists (select 1 from life_elder_rewrite_attempts a where a.rewrite_date=${rewriteDate}::date and a.slot=candidate_slot)
      and (select count(*) from life_elder_rewrite_attempts a where a.rewrite_date=${rewriteDate}::date) < ${LIFE_ELDER_REWRITE_DAILY_LIMIT}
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
    const reservation = { chapterId, source, rewriteDate, slot: Number(slots[0].slot), claimToken: String(claim[0].token) };

    return reservation;
  });
}

/** Record source conflicts distinctly; failed generation remains eligible without starving untouched stories. */
export async function markLifeElderRewriteFailure(reservation: LifeElderRewriteReservation, failure: LifeElderAttemptFailure): Promise<void> {
  await withReservedTransaction(async connection => {
    const changed = await connection.execute(sql`update life_elder_rewrites q set state=case
      when q.source_version->'chapter' is distinct from to_jsonb(c)
        or q.source_version->'videos' is distinct from (select jsonb_agg(to_jsonb(v)||jsonb_build_object('meta',v.meta-'elderRewriteState') order by v.id) from videos v where v.chapter_id=q.chapter_id)
      then 'conflict' else 'failed' end from chapters c
      where c.id=q.chapter_id and q.chapter_id=${reservation.chapterId} and q.state='generating' and q.claimed_at::text=${reservation.claimToken}
      returning q.state`);
    if (!changed.length) {
      return;
    }

    const failureJson = JSON.stringify(failure);
    const recorded = await connection.execute(sql`update life_elder_rewrite_attempts set failure=${failureJson}::jsonb
      where rewrite_date=${reservation.rewriteDate}::date and slot=${reservation.slot} and chapter_id=${reservation.chapterId}
      returning slot`);
    if (!recorded.length) {
      throw new Error("Không tìm thấy slot của lượt viết lại để ghi lỗi.");
    }

    await connection.execute(sql`update videos set meta=meta||jsonb_build_object('elderRewriteState',${String(changed[0].state)}::text) where chapter_id=${reservation.chapterId}`);
  });
}

/** Return a held source to the queue without spending its attempt, for a dispatch that could not start generating. */
export async function releaseLifeElderRewrite(reservation: LifeElderRewriteReservation): Promise<void> {
  await withReservedTransaction(async connection => {
    const released = await connection.execute(sql`update life_elder_rewrites set state='pending', claimed_at=null
      where chapter_id=${reservation.chapterId} and state='generating' and claimed_at::text=${reservation.claimToken} returning chapter_id`);
    if (!released.length) {
      return;
    }

    await connection.execute(sql`delete from life_elder_rewrite_attempts
      where rewrite_date=${reservation.rewriteDate}::date and slot=${reservation.slot} and chapter_id=${reservation.chapterId}`);
    await connection.execute(sql`update videos set meta=meta||jsonb_build_object('elderRewriteState','pending') where chapter_id=${reservation.chapterId}`);
  });
}

/** An operator explicitly chooses current edits or the immutable original backup after a conflict. */
export async function recoverLifeElderRewrite(input: {
  /** Chapter held by the durable queue. */
  chapterId: number;
  /** Current source adopts edits; backup restores the original records. */
  source: `${LifeElderRewriteRecoverySource}`;
}): Promise<void> {
  await withReservedTransaction(async connection => {
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_REWRITE_QUEUE_LOCK})`);
    const [worker] = await connection.execute(sql`select pg_try_advisory_xact_lock(${LIFE_ELDER_REWRITE_WORKER_LOCK}) as acquired`);
    if (!worker.acquired) {
      throw new Error("Lượt viết vẫn đang chạy; chưa thể chọn lại nguồn.");
    }

    await connection.execute(sql`select id from chapters where id=${input.chapterId} for update`);
    await connection.execute(sql`select pg_advisory_xact_lock(${LIFE_ELDER_ASSET_LOCK_NAMESPACE},${input.chapterId})`);
    await connection.execute(sql`select id from videos where chapter_id=${input.chapterId} order by id for update`);
    const [job] = await connection.execute(sql`select state from life_elder_rewrites where chapter_id=${input.chapterId} for update`);
    if (!job || !['pending','failed','conflict','generating'].includes(String(job.state))) {
      throw new Error("Chỉ chọn lại nguồn cho chương đang chờ hoặc gặp lỗi viết lại.");
    }

    const unsafe = await connection.execute(sql`select id from videos where chapter_id=${input.chapterId}
      and (youtube_video_id is not null or youtube_short_id is not null or upload_status in ('uploading','scheduled'))`);
    if (unsafe.length) {
      throw new Error("Video đã đăng hoặc đang đăng; không thể khôi phục nguồn.");
    }

    if (input.source === LifeElderRewriteRecoverySource.Backup) {
      const [backup] = await connection.select().from(appSettings).where(eq(appSettings.key, `life_elder_rewrite_backup:${input.chapterId}`));
      if (!backup) {
        throw new Error("Không tìm thấy bản sao lưu gốc.");
      }

      const original = backup.value as LifeElderRewriteSource;
      await connection.update(chapters).set({ ...original.chapter, createdAt: new Date(String(original.chapter.createdAt)), updatedAt: new Date() }).where(eq(chapters.id, input.chapterId));
      for (const video of original.videos) {
        const publishAt = video.publishAt ? new Date(String(video.publishAt)) : null;
        await connection.update(videos).set({ ...video, publishAt, createdAt: new Date(String(video.createdAt)), updatedAt: new Date() }).where(eq(videos.id, video.id));
      }
    }

    await connection.update(chapters).set({ status: LIFE_ELDER_REWRITE_DRAFT_CHAPTER_STATUS, updatedAt: new Date() }).where(eq(chapters.id, input.chapterId));
    await connection.execute(sql`update videos set status='held',error=${LIFE_ELDER_REWRITE_PENDING_MESSAGE},meta=coalesce(meta,'{}'::jsonb)||jsonb_build_object('slimRewriting',true,'elderRewriteState','pending') where chapter_id=${input.chapterId}`);
    const [chapter] = await connection.select().from(chapters).where(eq(chapters.id, input.chapterId));
    const [owner] = await connection.select().from(series).where(eq(series.id, chapter.seriesId));
    const siblings = await connection.select().from(videos).where(eq(videos.chapterId, input.chapterId)).orderBy(videos.id);
    const source: LifeElderRewriteSource = { chapter, series: owner, videos: siblings };
    await connection.execute(sql`update life_elder_rewrites set source=${JSON.stringify(source)}::jsonb,state='pending',claimed_at=null,
      source_version=jsonb_build_object('chapter',to_jsonb(c),'videos',(select jsonb_agg(to_jsonb(v)||jsonb_build_object('meta',v.meta-'elderRewriteState') order by v.id) from videos v where v.chapter_id=${input.chapterId}))
      from chapters c where c.id=${input.chapterId} and chapter_id=c.id`);
    await connection.update(series).set({ autoPublish: false }).where(eq(series.id, chapter.seriesId));
  });
}
