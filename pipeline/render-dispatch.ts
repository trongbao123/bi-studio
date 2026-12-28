// Đẩy mỗi video thành một job render.yml riêng (trần 355 phút/job) thay vì nhồi nhiều video vào một job daily.
// Khuôn theo `history-dispatch.ts`; không import `render.ts` (tránh vòng import) nên dựng tại chỗ nhận qua tham số.
import { and, eq, lt, ne, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { withReservedTransaction } from "@/db/transaction";
import { appSettings, chapters, series, videos } from "@/db/schema";
import { withoutRunningLegacyEdit } from "@/lib/crew/manual-edit-lease";
import { readChannelCalendar } from "./schedule";
import { pickSpacedSlot } from "./episode-plan";
import { channelRenderLimit } from "./render-limits";
import { metaPatchSql, metaWithoutKeysSql, sameHeldRevision } from "./video-meta";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { HISTORY_GENRE } from "@/lib/story/history";
import { notAwaitingUploadReconcile } from "@/lib/youtube-reconcile";
import { DETECTIVE_CHANNEL_KEY, DETECTIVE_GENRE } from "@/lib/detective/detective-story";
import { FOOTBALL_CHANNEL_KEY, FOOTBALL_GENRE, sharedPipelineSeries } from "@/lib/football/football-story";
import { WEB_ARTIST_ITEM_PREFIX } from "@/lib/web-artist/constants/web-artist.constant";
import { WebArtistItemStatus } from "@/lib/web-artist/enums/WebArtistItemStatus.enum";
import { isWebArtistPrimary } from "@/lib/web-artist/routing";
import { waitingWebTextVideoIds } from "@/lib/web-text/records";

const DEFAULT_MAX_RENDER_JOBS = 3;
/** Quá ngần này mili giây GitHub chưa trả lời thì bỏ dispatch (rơi về dựng tại chỗ) thay vì treo daily. */
const DISPATCH_TIMEOUT_MS = 15_000;

/** Số job từ biến môi trường: số nguyên ≥ 0 (0 = tắt dispatch); trống/rác/âm/lẻ → mặc định. */
function configuredMaxJobs(raw: string | undefined): number {
  const jobs = Number(raw);
  if (!raw?.trim() || !Number.isInteger(jobs) || jobs < 0) return DEFAULT_MAX_RENDER_JOBS;
  return jobs;
}

/**
 * Trần số job render.yml (video thường) chạy cùng lúc — mỗi job dựng 1 video, chừa phút Actions cho việc khác.
 * Đổi bằng biến `RENDER_MAX_JOBS`; `0` = rollback về dựng tất cả trong job daily.
 */
export const MAX_RENDER_JOBS = configuredMaxJobs(process.env.RENDER_MAX_JOBS);

/** Video đứng đầu hàng đợi (đã sắp thứ tự) được đẩy job riêng ở lượt này, tối đa `maxJobs`; phần còn lại giữ `queued` cho lượt sau. */
export function renderDispatchPlan(queue: readonly { id: number }[], maxJobs = MAX_RENDER_JOBS): number[] {
  return queue.slice(0, maxJobs).map((video) => video.id);
}

export type RenderJobsInput = {
  queue: readonly { id: number; channel?: string }[];
  inFlight: number;
  maxJobs?: number;
  perChannel?: number;
  busyChannels?: ReadonlyMap<string, number>;
};

/** Lấy theo thứ tự đã xếp, trừ cả job đã gửi nhưng runner chưa nhận. */
export function renderJobsToStart({ queue, inFlight, maxJobs = MAX_RENDER_JOBS, perChannel = channelRenderLimit(), busyChannels }: RenderJobsInput): number[] {
  if (maxJobs === 0) return queue.map((video) => video.id);
  const counts = new Map(busyChannels);
  const selected: number[] = [];
  for (const video of queue) {
    if (selected.length + inFlight >= maxJobs) break;
    if (video.channel) {
      const busy = counts.get(video.channel) ?? 0;
      if (busy >= perChannel) continue;
      counts.set(video.channel, busy + 1);
    }
    selected.push(video.id);
  }
  return selected;
}

/** Một video chờ render trong hàng đợi chung (không gồm lịch sử — `historyauto` lo trọn vòng riêng). */
export type RenderQueueRow = {
  id: number; channel: string; genre: string; rank?: number | null;
  /** Số bước tiến độ đã `done` của lượt dựng trước — video dở nhiều nhất dựng tiếp trước video mới. */
  doneSteps?: number | null;
};

/** `meta.renderRank` (chủ kênh/AI xếp theo số liệu view): nhỏ dựng trước, video không có hạng đứng sau mọi video có hạng. */
function byRank(a: RenderQueueRow, b: RenderQueueRow) {
  return (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER);
}

/** Video đã làm dở nhiều bước hơn thì đứng trước (hoàn thành cái đang dở trước khi bốc cái mới); không có số = chưa làm bước nào. */
function byDoneSteps(a: RenderQueueRow, b: RenderQueueRow) {
  return (b.doneSteps ?? 0) - (a.doneSteps ?? 0);
}

const mainChannelRank = (row: RenderQueueRow) => Number(row.channel === "main");

/**
 * Thứ tự hàng đợi render: kênh phụ (đang ưu tiên) trước kênh gốc, cùng kênh theo hạng → video dở nhiều bước → id.
 * Video lịch sử và bóng đá không vào đây (dựng bằng `renderVideo` chung là sai pipeline).
 */
export function sortRenderQueue<Row extends RenderQueueRow>(rows: Row[]): Row[] {
  const shared = sharedPipelineSeries(rows);
  const ordered = shared.sort((a, b) => mainChannelRank(a) - mainChannelRank(b) || byRank(a, b) || byDoneSteps(a, b) || a.id - b.id);

  return ordered;
}

/**
 * Đẩy job render.yml dựng riêng video `videoId`. Trả `true` khi GitHub nhận lệnh; tạm ngưng AI, thiếu token/repo,
 * 403 (token thiếu `actions: write`) hay lỗi mạng đều trả `false` và chỉ log — bên gọi tự dựng tại chỗ.
 */
export async function dispatchRenderJob(videoId: number): Promise<boolean> {
  const paused = await studioAiPaused().catch((error) => {
    console.warn("⚠ Không đọc được trạng thái tạm ngưng AI:", error instanceof Error ? error.message : error);
    return true;
  });
  if (paused || MAX_RENDER_JOBS === 0) return false;
  const token = process.env.GH_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY ?? process.env.GH_REPO;
  if (!token || !repo) {
    console.log(`  Video #${videoId}: thiếu quyền actions:write — không đẩy được job riêng, dựng tại chỗ`);
    return false;
  }
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/render.yml/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: JSON.stringify({ ref: "main", inputs: { video_id: String(videoId) } }),
    signal: AbortSignal.timeout(DISPATCH_TIMEOUT_MS),
  }).catch((error) => ({ ok: false, status: String(error) }) as const);
  if (!res.ok) {
    console.log(`  Video #${videoId}: dispatch lỗi ${res.status} — dựng tại chỗ`);
    return false;
  }
  return true;
}

/** Đẩy job riêng cho video; không đẩy được thì dựng ngay tại chỗ bằng `renderLocally` (lỗi của nó ném nguyên vẹn lên bên gọi). */
export async function renderOrDispatch(videoId: number, renderLocally: (videoId: number) => Promise<unknown>): Promise<"dispatched" | "rendered"> {
  if (await dispatchRenderJob(videoId)) return "dispatched";
  await renderLocally(videoId);
  return "rendered";
}

/** Video vừa được đẩy job riêng chưa tới ngần này phút thì chưa đẩy lại — job cần thời gian chạy lên và nhận video. */
const RENDER_REDISPATCH_MINUTES = 30;
const MS_PER_MINUTE = 60_000;

/** Số bước tiến độ đã `done` của video (SQL) — video dở nhiều bước được dựng tiếp trước video mới. */
export const renderDoneStepsSql = sql<number>`(select count(*)::int from jsonb_each(coalesce(${videos.progress}->'steps', '{}'::jsonb)) as step(key, value) where step.value->>'state' = 'done')`;

/**
 * Video không đang được viết lại truyện (`meta.slimRewriting`, xem life-rewrite.ts). `renderVideo` hoãn nhận video đó, nên nếu nó
 * đứng đầu hàng thì chiếm "1 video/kênh" mỗi lượt mà không dựng được gì, chặn cả hàng phía sau — loại khỏi hàng đợi ngay từ đầu.
 */
export const notSlimRewriting = () => sql`${videos.meta}->>'slimRewriting' is distinct from 'true'`;

/**
 * Video không còn mục nào chờ extension vẽ ảnh (hàng vẽ `web_artist:<id>:*`). `renderVideo` thoát ngay khi còn mục chờ vẽ
 * và web đứng đầu routing, nên video đó đứng đầu hàng (đã xong nhiều bước) sẽ chiếm suất của kênh mỗi lượt mà không dựng được gì —
 * loại khỏi hàng đợi cho tới khi vẽ đủ. Web không còn đứng đầu (đổi sang AI khác) thì mục pending không chặn, video quay lại hàng dựng.
 * @param webPrimary - web đang là nguồn vẽ chính (`isWebArtistPrimary`)
 * @returns điều kiện SQL trên bảng `videos`
 */
export const notWaitingForWebArtist = (webPrimary: boolean) => {
  if (!webPrimary) {
    return sql`true`;
  }

  return sql`not exists (
  select 1 from ${appSettings} as web_item
  where starts_with(web_item.key, ${WEB_ARTIST_ITEM_PREFIX} || ${videos.id}::text || ':')
    and web_item.value->>'status' = ${WebArtistItemStatus.Pending}
)`;
};

/** Video chưa được đẩy job riêng trong `RENDER_REDISPATCH_MINUTES` phút qua (quá hạn mà job không chạy thì tự đủ điều kiện đẩy lại). */
export function notDispatchedRecently(now: Date) {
  const cutoff = new Date(now.getTime() - RENDER_REDISPATCH_MINUTES * MS_PER_MINUTE).toISOString();
  return sql`coalesce((${videos.meta}->>'renderDispatchedAt')::timestamptz, 'epoch'::timestamptz) < ${cutoff}::timestamptz`;
}

/** Bộ không có bộ dựng riêng (xét cả thể loại lẫn khoá kênh, như `hasOwnRenderer`). */
const sharedRendererSeries = sql`(${series.genre} is distinct from ${FOOTBALL_GENRE} and ${series.channel} is distinct from ${FOOTBALL_CHANNEL_KEY} and ${series.genre} is distinct from ${DETECTIVE_GENRE} and ${series.channel} is distinct from ${DETECTIVE_CHANNEL_KEY})`;

/** Video thường (không lịch sử, không bóng đá hay trinh thám, không tập hợp, không đang sửa tay) — điều kiện chung của hàng đợi render job riêng. */
const regularVideo = (includeCompilations = false) => {
  const singleOnly = includeCompilations ? undefined : sql`${videos.meta}->'compilation' is null`;
  const condition = and(
    sql`${series.genre} is distinct from ${HISTORY_GENRE}`,
    sharedRendererSeries,
    singleOnly,
    sql`${videos.meta}->'manualEditLease' is null`,
  );

  return condition;
};

type RenderTransaction = ReturnType<typeof db>;

/** Claim tay, daily và chain dùng chung khóa vì cả ba cùng tiêu thụ trần toàn cục. */
export async function lockRenderCapacity(tx: RenderTransaction) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('mts-render-capacity'))`);
}

async function renderJobsInFlight(tx: RenderTransaction, now: Date, excludeId?: number) {
  const rows = await tx.select({ channel: series.channel }).from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(regularVideo(true), excludeId === undefined ? undefined : ne(videos.id, excludeId), or(
      and(eq(videos.status, "rendering"), sql`${videos.meta}->'compilation' is null`),
      and(eq(videos.status, "queued"), sql`not (${notDispatchedRecently(now)})`),
    )));
  const channels = new Map<string, number>();
  for (const row of rows) channels.set(row.channel, (channels.get(row.channel) ?? 0) + 1);
  return { count: rows.length, channels };
}

type RenderReservation = { channel?: string; resumeId?: number };

/** Trạng thái video đang xếp hàng dựng. */
const QUEUED_VIDEO_STATUS = "queued";

/** Phạm vi đọc hàng đợi dựng. */
type QueueRead = {
  /** Transaction đang giữ khoá dung lượng render. */
  tx: RenderTransaction;
  /** Thời điểm đọc hàng đợi. */
  now: Date;
  /** Web đang là nguồn vẽ chính (quyết định có loại video chờ vẽ hay không). */
  webPrimary: boolean;
  /** Chỉ lấy video của kênh này. */
  channel?: string;
  /** Chỉ lấy đúng video này (dựng tiếp). */
  id?: number;
  /** Có lấy cả bản gộp không. */
  includeCompilations?: boolean;
  /** Bộ truyện dựng tay được tính vào phạm vi. */
  manualSeriesId?: number;
  awaitingText?: readonly number[];
};

/**
 * Hàng video đang xếp hàng dựng thoả mọi điều kiện nhận (không chờ viết lại, không chờ vẽ ảnh khi web đứng đầu).
 * @param read - phạm vi đọc (transaction, thời điểm, trạng thái web, kênh/video/bộ truyện)
 * @returns truy vấn các hàng đủ điều kiện
 */
function queuedRenderRows({ tx, now, webPrimary, channel, id, includeCompilations, manualSeriesId, awaitingText = [] }: QueueRead) {
  const columns = {
    id: videos.id, channel: series.channel, genre: series.genre, rank: sql<number | null>`(${videos.meta}->>'renderRank')::int`,
    compilation: sql<boolean>`${videos.meta}->'compilation' is not null`,
    reservedSlot: sql<string | null>`${videos.meta}->>'renderQueuePublishAt'`, doneSteps: renderDoneStepsSql, episodeChapters: series.episodeChapters, publishAt: videos.publishAt, youtubeId: videos.youtubeVideoId,
  };
  const manualSeries = manualSeriesId ? eq(series.id, manualSeriesId) : undefined;
  const inScope = id ? undefined : or(eq(series.autopilot, true), manualSeries);
  const inChannel = channel ? eq(series.channel, channel) : undefined;
  const isResumeTarget = id ? eq(videos.id, id) : undefined;
  const hasText = awaitingText.length ? notInArray(videos.id, [...awaitingText]) : undefined;
  const eligible = and(
    regularVideo(includeCompilations), inScope, inChannel, eq(videos.status, QUEUED_VIDEO_STATUS), withoutRunningLegacyEdit(), notSlimRewriting(),
    notWaitingForWebArtist(webPrimary), hasText, isResumeTarget, notDispatchedRecently(now),
  );
  const rows = tx.select(columns).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).innerJoin(series, eq(series.id, chapters.seriesId)).where(eligible);

  return rows;
}

/** Đặt lịch và giữ dung lượng trước khi gửi workflow. Không giữ transaction trong lúc gọi GitHub. */
export async function reserveRenderJobs({ channel, resumeId }: RenderReservation = {}): Promise<number[]> {
  const webPrimary = await isWebArtistPrimary();
  const awaitingText = resumeId ? [] : await waitingWebTextVideoIds();

  return withReservedTransaction(async tx => {
    await lockRenderCapacity(tx);
    const now = new Date();
    // Daily chuyển bản gộp chờ sửa qua holdCompilationForRework; bản gộp không giữ lịch video chương.
    const rows = await queuedRenderRows({ tx, now, webPrimary, channel, id: resumeId, includeCompilations: !channel && !resumeId, awaitingText });
    const flight = await renderJobsInFlight(tx, now, resumeId);
    const queue = sortRenderQueue(rows);
    const selected = renderJobsToStart({ queue, inFlight: flight.count, busyChannels: flight.channels });
    const ids = channel || resumeId ? selected.slice(0, 1) : selected;
    if (MAX_RENDER_JOBS === 0) return channel || resumeId ? [] : ids;
    const selectedIds = new Set(ids);
    const slots = await scheduleParallelRenders(tx, queue.filter(row => selectedIds.has(row.id)), now);
    for (const id of ids) {
      const publishAt = slots.get(id);
      const meta = metaPatchSql({ renderDispatchedAt: now.toISOString(), renderQueuePublishAt: publishAt?.toISOString() });
      await tx.update(videos).set({ publishAt, meta }).where(eq(videos.id, id));
    }
    return ids;
  });
}

/** Giữ chỗ cho một lượt tiếp theo; GitHub từ chối thì trả lại dung lượng cho daily. */
export async function dispatchNextRender(request: RenderReservation): Promise<number | null> {
  const [id] = await reserveRenderJobs(request);
  if (id === undefined) return null;
  if (await dispatchRenderJob(id)) return id;
  await db().update(videos).set({ meta: metaWithoutKeysSql(["renderDispatchedAt"]) }).where(and(eq(videos.id, id), eq(videos.status, "queued")));
  return null;
}

type PublishableRender = { compilation?: boolean; reservedSlot?: string | null; id: number; channel: string; episodeChapters: number; youtubeId: string | null; publishAt: Date | null };
type RenderCalendar = {
  queue: readonly Pick<PublishableRender, "id" | "publishAt" | "reservedSlot">[];
  reservedThrough?: number;
  taken: readonly Date[];
  hourUtc: number;
  spacing: number;
  now: Date;
};
const RENDER_JOB_MINUTES = 355;

/** Gán ngày theo thứ tự hàng đợi, giữ lịch cũ nếu còn hợp lệ và đúng thứ tự. */
export function planRenderPublishSlots({ queue, taken, hourUtc, spacing, now, reservedThrough = 0 }: RenderCalendar) {
  const slots = new Map<number, Date>();
  const occupied = [...taken];
  const renderDeadline = now.getTime() + RENDER_JOB_MINUTES * MS_PER_MINUTE;
  let previous = 0;
  for (const row of queue) {
    const current = row.publishAt?.getTime() ?? 0;
    const earliest = new Date(Math.max(renderDeadline, previous));
    // Một lượt chain sau phải nối sau các suất đã giữ, kể cả khi giữa lịch cũ còn ngày trống.
    const tail = occupied.reduce((latest, at) => Math.max(latest, at.getTime()), earliest.getTime());
    const alreadyReserved = row.reservedSlot != null && row.reservedSlot === row.publishAt?.toISOString();
    const keepCurrent = (alreadyReserved || (current > earliest.getTime() && current > reservedThrough)) && current > previous
      && !occupied.some(at => at.toISOString().slice(0, 10) === row.publishAt?.toISOString().slice(0, 10));
    const slot = keepCurrent ? new Date(current) : pickSpacedSlot(occupied, hourUtc, spacing, new Date(tail));
    slots.set(row.id, slot);
    occupied.push(slot);
    previous = slot.getTime();
  }
  return slots;
}

async function scheduleParallelRenders(tx: RenderTransaction, queue: PublishableRender[], now: Date) {
  const slots = new Map<number, Date>();
  if (channelRenderLimit() === 1) return slots;
  const publishable = queue.filter(row => !row.compilation && !row.episodeChapters && !row.youtubeId);
  for (const channel of new Set(publishable.map(row => row.channel))) {
    const rows = publishable.filter(row => row.channel === channel);
    const ids = new Set(rows.map(row => row.id));
    const calendar = await readChannelCalendar({ channel, now, connection: tx });
    const otherSlots = calendar.taken.filter(row => !ids.has(row.id));
    const reservedThrough = otherSlots.reduce((last, row) => row.meta?.renderQueuePublishAt === row.at?.toISOString() ? Math.max(last, row.at!.getTime()) : last, 0);
    const taken = otherSlots.map(row => row.at!);
    for (const [id, at] of planRenderPublishSlots({ ...calendar, queue: rows, taken, now, reservedThrough })) slots.set(id, at);
  }
  return slots;
}

/** The queue record observed before preparing a render. */
type RenderClaim = {
  /** Revision before the worker read the chapter. */
  heldRevision?: string;
  /** Video to claim. */
  videoId: number;
  /** Series used to reserve a publication slot. */
  seriesId: number;
  /** Channel whose render capacity applies. */
  channel: string;
  /** Number of chapters grouped into an episode. */
  episodeChapters: number;
  /** Workflow run tracking the render. */
  runUrl: string | null;
};

/**
 * Chỉ chủ claim được nhận mới có quyền khởi tạo lại tiến độ của video.
 * @param claim - Queue snapshot and worker identity.
 * @returns Claim status and publication reservation if acquired.
 */
export async function claimRenderJob({ heldRevision, videoId, seriesId, channel, episodeChapters, runUrl }: RenderClaim) {
  const webPrimary = await isWebArtistPrimary();

  return withReservedTransaction(async tx => {
    await lockRenderCapacity(tx);
    const now = new Date();
    const flight = await renderJobsInFlight(tx, now, videoId);
    if ((flight.channels.get(channel) ?? 0) >= channelRenderLimit() || (MAX_RENDER_JOBS > 0 && flight.count >= MAX_RENDER_JOBS)) {
      await tx.update(videos).set({ meta: metaWithoutKeysSql(["renderDispatchedAt"]) }).where(and(eq(videos.id, videoId), eq(videos.status, "queued")));
      return { state: "full" } as const;
    }
    const staleBefore = new Date(now.getTime() - RENDER_REDISPATCH_MINUTES * MS_PER_MINUTE);
    const manualQueue = channelRenderLimit() > 1 && !episodeChapters ? await queuedRenderRows({ tx, now, webPrimary, channel, manualSeriesId: seriesId }) : [];
    const [row] = await tx.update(videos).set({
      status: "rendering", error: null, runUrl, progress: { steps: {} }, updatedAt: now,
      meta: metaWithoutKeysSql(["renderPauseKind", "renderDispatchedAt"]),
      uploadStatus: sql`case when ${videos.youtubeVideoId} is null then 'none' else ${videos.uploadStatus} end`,
      uploadError: sql`case when ${videos.youtubeVideoId} is not null then ${videos.uploadError} end`,
    }).where(and(eq(videos.id, videoId), sameHeldRevision(heldRevision), sql`${videos.meta}->'manualEditLease' is null`, withoutRunningLegacyEdit(), notAwaitingUploadReconcile,
      or(eq(videos.status, "queued"), eq(videos.status, "failed"), and(eq(videos.status, "rendering"), lt(videos.updatedAt, staleBefore)))))
      .returning({ publishAt: videos.publishAt, youtubeId: videos.youtubeVideoId, reservedSlot: sql<string | null>`${videos.meta}->>'renderQueuePublishAt'` });
    if (!row) return { state: "unavailable" } as const;
    // Lệnh render tay cũng cần giữ chỗ; job đã nhận lịch của dispatcher phải dùng lại lịch đó.
    const hasReservation = row.publishAt && row.reservedSlot === row.publishAt.toISOString();
    if (hasReservation || row.youtubeId || episodeChapters || channelRenderLimit() === 1) {
      return { state: "claimed", publishAt: row.publishAt, reservedSlot: row.reservedSlot } as const;
    }
    const ordered = sortRenderQueue(manualQueue);
    const index = ordered.findIndex(video => video.id === videoId);
    const predecessors = index < 0 ? [] : ordered.slice(0, index);
    const slots = await scheduleParallelRenders(tx, [...predecessors, { ...row, id: videoId, channel, episodeChapters }], now);
    for (const [id, publishAt] of slots) {
      await tx.update(videos).set({ publishAt, meta: metaPatchSql({ renderQueuePublishAt: publishAt.toISOString() }) }).where(eq(videos.id, id));
    }
    const publishAt = slots.get(videoId) ?? null;
    return { state: "claimed", publishAt, reservedSlot: publishAt?.toISOString() } as const;
  });
}
