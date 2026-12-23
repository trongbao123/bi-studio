import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos, type Video, type VideoMeta, type VideoQc } from "@/db/schema";
import { visibleChannelFilter } from "@/lib/channel-filter";
import type { QcIssue } from "@/lib/crew/qc-types";
import { TITLES, type NodeId } from "@/lib/flow/model";
import type { VideoProgress } from "@/lib/flow/progress";
import { lifeElderIssues } from "./story/life-elder";
import { editableHeldChapter } from "./story/held-chapter-edit";
import { isLifeStory } from "@/lib/story/life";
import { splitTodoVideos } from "@/lib/video-review";

export type SeriesCard = {
  id: number;
  title: string;
  channel: string;
  genre: string;
  autopilot: boolean;
  /** Số chương tự viết tối đa mỗi ngày. */
  chaptersPerDay: number;
  total: number;
  pending: number;
  approved: number;
  /** Video mới nhất có thumbnail — làm bìa truyện. */
  coverVideoId: number | null;
  /** Id asset của thumbnail bìa — đưa vào URL để cache ảnh lâu dài. */
  coverVersion: number | null;
};

/** `channel`: chỉ bộ của kênh đó (null = mọi kênh trừ kênh ẩn). */
export async function seriesCards(channel: string | null = null): Promise<SeriesCard[]> {
  const rows = await db()
    .select({
      id: series.id,
      title: series.title,
      channel: series.channel,
      genre: series.genre,
      autopilot: series.autopilot,
      chaptersPerDay: series.chaptersPerDay,
      total: count(chapters.id),
      pending: sql<number>`count(*) filter (where ${chapters.status} = 'draft')`.mapWith(Number),
      approved: sql<number>`count(*) filter (where ${chapters.status} = 'approved')`.mapWith(Number),
    })
    .from(series)
    .leftJoin(chapters, eq(chapters.seriesId, series.id))
    .where(visibleChannelFilter(channel))
    .groupBy(series.id)
    .orderBy(desc(series.createdAt));
  const covers = await db()
    .selectDistinctOn([chapters.seriesId], { seriesId: chapters.seriesId, id: videos.id, assets: videos.assets })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(sql`${videos.assets} ? 'thumbnail.jpg'`)
    .orderBy(chapters.seriesId, desc(videos.id));
  const cover = new Map(covers.map((c) => [c.seriesId, c]));
  return rows.map((r) => ({ ...r, coverVideoId: cover.get(r.id)?.id ?? null, coverVersion: cover.get(r.id)?.assets["thumbnail.jpg"] ?? null }));
}

export type VideoCard = {
  id: number;
  status: Video["status"];
  uploadStatus: Video["uploadStatus"];
  error: string | null;
  durationSec: number | null;
  publishAt: string | null;
  hasThumb: boolean;
  /** File làm bìa: thumbnail.jpg, hoặc ảnh cảnh đầu (chương nội bộ). */
  thumbFile: string;
  /** Id asset của thumbnail (null = chưa có). */
  thumbVersion: number | null;
  /** Thumbnail đang dùng trên YouTube (đồng bộ về) — ưu tiên hơn ảnh app dựng, vì người dùng hay đổi tay. */
  ytThumb: string | null;
  /** public / private / unlisted theo YouTube (null = chưa đồng bộ). */
  ytPrivacy: string | null;
  chapterNo: number;
  chapterTitle: string;
  seriesTitle: string;
  /** Có = bản gộp chương from–to (chapterNo = chương cuối). */
  compilation: { from: number; to: number; episodeNo: number | null } | null;
  /** Video chương nội bộ của chế độ tập (nguyên liệu ghép, không đăng lẻ). */
  internal: boolean;
  /** Có = Short cắt cảnh từ một chương (row riêng): tiêu đề Short và điểm vidIQ của nó. */
  shortClip: { title: string; score: number | null } | null;
  /** Bước đang chạy, vd "Vẽ ảnh cảnh 18/30" — chỉ có với pipeline ghi tiến độ. */
  live: string | null;
  /** 0–1, tiến độ cả video khi đang render. */
  pct: number | null;
  /** Id video YouTube (dài / Short) để hiện lượt xem — null khi chưa đăng. */
  youtubeVideoId: string | null;
  youtubeShortId: string | null;
  /** Khoá kênh YouTube của bộ truyện (xem `series.channel`) — để hiện nhãn kênh khi xem "Tất cả". */
  channel: string;
};

const RENDER: NodeId[] = ["agent", "tts", "images", "video"];

/** Tóm tắt tiến độ cho thẻ video: bước đang chạy + % chung (mỗi bước render là 1/4). */
export function liveSummary(p: VideoProgress | null | undefined): { live: string | null; pct: number | null } {
  const steps = p?.steps ?? {};
  if (!Object.keys(steps).length) return { live: null, pct: null };
  let pct = 0;
  let live: string | null = null;
  for (const id of RENDER) {
    const s = steps[id];
    if (!s) continue;
    const parts = [s.long, s.short].filter((x) => x && x.total > 0) as { done: number; total: number }[];
    const frac = s.state === "done" || s.state === "skip" ? 1 : parts.length ? parts.reduce((a, x) => a + x.done, 0) / parts.reduce((a, x) => a + x.total, 0) : 0;
    pct += frac / RENDER.length;
    if (s.state === "run" && !live) live = s.long ? `${TITLES[id]} ${s.long.done}/${s.long.total}` : TITLES[id];
  }
  return { live, pct };
}

export type VideoKind = "episode" | "internal" | "short";

/** Ảnh bìa thẻ: thumbnail; chương nội bộ không có thumbnail thì lấy ảnh cảnh đầu tiên đã vẽ (long-img-N.jpg nhỏ nhất). */
export function coverOf(assets: Record<string, number>): { file: string; version: number } | null {
  if (assets["thumbnail.jpg"]) return { file: "thumbnail.jpg", version: assets["thumbnail.jpg"] };
  const scene = Object.keys(assets)
    .map((f) => ({ f, n: Number(f.match(/^long-img-(\d+)\.jpg$/)?.[1] ?? NaN) }))
    .filter((x) => Number.isFinite(x.n))
    .sort((a, b) => a.n - b.n)[0];
  return scene ? { file: scene.f, version: assets[scene.f] } : null;
}

/** `channel`: chỉ video của kênh đó (null/undefined = mọi kênh trừ kênh ẩn). */
type VideoFilter = { statuses?: Video["status"][]; kind?: VideoKind; q?: string; channel?: string | null; seriesId?: number | null };

/** Điều kiện lọc dùng chung cho danh sách và đếm tổng (phân trang). */
function videoWhere(opts: VideoFilter) {
  const isEpisode = sql`${videos.meta}->'compilation'->>'episode' = 'true'`;
  const isShortClip = sql`${videos.meta}->'shortClip' is not null`;
  const isInternal = sql`${series.episodeChapters} > 0 and ${videos.meta}->'compilation' is null and ${videos.meta}->'shortClip' is null and ${videos.youtubeVideoId} is null`;
  // Tìm theo tên chương / tên truyện / tiêu đề YouTube / số chương ("12" hoặc "chương 12").
  const q = opts.q?.trim();
  const num = q?.match(/^(?:ch(?:ương|uong)?\s*)?(\d+)$/i)?.[1];
  const search = q
    ? num
      ? eq(chapters.number, Number(num))
      : sql`(${chapters.title} ilike ${`%${q}%`} or ${series.title} ilike ${`%${q}%`} or ${videos.meta}->>'title' ilike ${`%${q}%`})`
    : undefined;
  const where = and(
    search,
    visibleChannelFilter(opts.channel ?? null),
    opts.seriesId ? eq(series.id, opts.seriesId) : undefined,
    opts.statuses ? inArray(videos.status, opts.statuses) : undefined,
    opts.kind === "episode" ? isEpisode : opts.kind === "internal" ? isInternal : opts.kind === "short" ? isShortClip : undefined,
  );
  return where;
}

/** Bộ truyện có video khớp bộ lọc (bỏ qua lọc truyện) — làm chip lọc, nhiều video nhất trước. */
export async function videoSeriesFacets(opts: Omit<VideoFilter, "seriesId">, limit = 8) {
  const n = count(videos.id);
  return db()
    .select({ id: series.id, title: series.title, n })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(videoWhere(opts))
    .groupBy(series.id)
    .orderBy(desc(n))
    .limit(limit);
}

/** Thẻ video + những gì panel duyệt cần: bản xuất đang duyệt (asset long.mp4), điểm QC, lỗi upload. */
export async function videoPanel(id: number) {
  const [row] = await db()
    .select({
      id: videos.id, status: videos.status, uploadStatus: videos.uploadStatus, error: videos.error,
      durationSec: videos.durationSec, publishAt: videos.publishAt, assets: videos.assets,
      youtubeVideoId: videos.youtubeVideoId, youtubeShortId: videos.youtubeShortId,
      meta: sql<VideoCardMeta | null>`case when ${videos.meta} is null then null else jsonb_build_object(
        'title', ${videos.meta}->'title', 'shortTitle', ${videos.meta}->'shortTitle',
        'yt', ${videos.meta}->'yt', 'compilation', ${videos.meta}->'compilation', 'shortClip', ${videos.meta}->'shortClip') end`,
      progress: sql<VideoProgress | null>`case when ${videos.status} = 'rendering' then ${videos.progress} else null end`,
      chapterNo: chapters.number, chapterTitle: chapters.title, seriesTitle: series.title, episodeChapters: series.episodeChapters, channel: series.channel,
      seriesId: series.id, chapterId: chapters.id, genre: series.genre,
      heldContent: sql<string | null>`case when ${editableHeldChapter} then ${chapters.content} end`,
      elderProfile: chapters.elderProfile,
      elderOpeningWarning: sql<string | null>`${videos.meta}->>'elderOpeningWarning'`,
      metadataIssues: sql<string[] | null>`${videos.meta}->'metadataIssues'`,
      slimRewriting: sql<boolean>`coalesce(${videos.meta}->>'slimRewriting', '') = 'true'`,
      qcScore: sql<number | null>`case when jsonb_typeof(${videos.qc}->'score') = 'number' then (${videos.qc}->>'score')::double precision end`,
      qcEngine: sql<"cpu" | "kaggle" | null>`${videos.qc}->>'engine'`,
      cpuBudgetExhausted: sql<boolean>`(${videos.qc}->>'cpuBudgetExhausted') = 'true'`,
      qcAiUnavailable: sql<NonNullable<VideoQc["aiUnavailable"]> | null>`${videos.qc}->>'aiUnavailable'`,
      qcIssues: sql<QcIssue[] | null>`case when jsonb_typeof(${videos.qc}->'issues') = 'array' then ${videos.qc}->'issues' end`,
      uploadError: videos.uploadError, updatedAt: videos.updatedAt,
      // Short đi kèm: bỏ `cues` của từng clip (nặng, panel không dùng).
      shorts: sql<CompanionShorts | null>`case when ${videos.meta} ? 'companionShort' then jsonb_build_object(
        'status', ${videos.meta}->'companionShort'->'status', 'error', ${videos.meta}->'companionShort'->'error',
        'clips', (select coalesce(jsonb_agg(c - 'cues'), '[]'::jsonb) from jsonb_array_elements(coalesce(${videos.meta}->'companionShort'->'clips', '[]'::jsonb)) c)) end`,
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(videos.id, id))
    .limit(1);
  if (!row) return null;

  const { heldContent, elderProfile, elderOpeningWarning, metadataIssues, ...panelRow } = row;
  const editableChapter = heldContent !== null && elderProfile !== null;
  const scriptIssues = editableChapter ? lifeElderIssues({ profile: elderProfile, content: heldContent }) : [];
  const { seriesId, chapterId, genre, slimRewriting, qcScore, qcEngine, cpuBudgetExhausted, qcAiUnavailable, qcIssues, uploadError, updatedAt, shorts, ...card } = panelRow;

  const publicCard = toVideoCard(card);
  const pendingIssues = card.youtubeVideoId ? null : metadataIssues;

  return {
    card: publicCard,
    genre,
    editableChapter, scriptIssues,
    elderOpeningWarning,
    metadataIssues: pendingIssues,
    seriesId, chapterId, life: isLifeStory({ genre }), slimRewriting, qcScore, qcEngine, qcAiUnavailable, cpuBudgetExhausted, qcIssues: qcIssues ?? [], aiQcGap: cpuBudgetExhausted || qcAiUnavailable === "cpu" || qcAiUnavailable === "quota" || qcAiUnavailable === "kaggle" || qcAiUnavailable === "disabled", uploadError, updatedAt: updatedAt.toISOString(), shorts,
    longAssetId: card.assets["long.mp4"] ?? null,
  };
}

type CompanionState = NonNullable<VideoMeta["companionShort"]>;
/** Trạng thái Short đi kèm cho panel (không có cues của clip). */
export type CompanionShorts = Pick<CompanionState, "status" | "error"> & { clips: Omit<NonNullable<CompanionState["clips"]>[number], "cues">[] };

export type VideoPanelData = NonNullable<Awaited<ReturnType<typeof videoPanel>>>;

/** Tổng số video khớp bộ lọc — để hiện số trang. */
export async function videoCount(opts: VideoFilter = {}) {
  const [r] = await db()
    .select({ n: count() })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(videoWhere(opts));
  return r?.n ?? 0;
}

export async function videoCards(
  opts: { limit?: number; offset?: number } & VideoFilter = {},
): Promise<VideoCard[]> {
  const where = videoWhere(opts);
  const rows = await db()
    .select({
      id: videos.id, status: videos.status, uploadStatus: videos.uploadStatus, error: videos.error,
      durationSec: videos.durationSec, publishAt: videos.publishAt, assets: videos.assets,
      youtubeVideoId: videos.youtubeVideoId, youtubeShortId: videos.youtubeShortId,
      // Chỉ lấy vài khoá của `meta` (cả blob có mô tả 5000 ký tự, tags, titleOptions… mà thẻ không dùng).
      meta: sql<VideoCardMeta | null>`case when ${videos.meta} is null then null else jsonb_build_object(
        'title', ${videos.meta}->'title', 'shortTitle', ${videos.meta}->'shortTitle',
        'yt', ${videos.meta}->'yt', 'compilation', ${videos.meta}->'compilation', 'shortClip', ${videos.meta}->'shortClip') end`,
      // `progress` là cột NẶNG NHẤT (cảnh, prompt, nhật ký, clip i2v) và chỉ dùng cho video đang render
      // → chỉ kéo về đúng những dòng đó, còn lại trả null. Trước đây kéo cả blob cho mọi dòng của mọi trang.
      progress: sql<VideoProgress | null>`case when ${videos.status} = 'rendering' then ${videos.progress} else null end`,
      chapterNo: chapters.number, chapterTitle: chapters.title, seriesTitle: series.title, episodeChapters: series.episodeChapters, channel: series.channel,
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(where)
    .orderBy(desc(videos.id))
    .limit(opts.limit ?? 60)
    .offset(opts.offset ?? 0);
  return rows.map(toVideoCard);
}

/** Thẻ video của trang Video: thêm những gì cần để gập truyện đã dừng, ghi tiêu đề đã duyệt và ô chữ dự phòng. */
export type HubCard = VideoCard & {
  /** Bộ truyện. */
  seriesId: number;
  /** Truyện còn được máy tự viết. */
  isAutopilot: boolean;
  /** `meta.title` — tiêu đề video đã duyệt. */
  publishTitle: string | null;
  /** Chữ trên thumbnail. */
  thumbText: string | null;
  /** Đã có bản xuất long.mp4. */
  hasExport: boolean;
  /** Chưa đăng và còn lỗi tiêu đề/mô tả/thẻ. */
  metadataPending: boolean;
};

/**
 * @param opts - bộ lọc dùng chung với danh sách video và trần số dòng
 * @returns thẻ cho trang Video, một truy vấn, không kéo nội dung truyện
 */
export async function videoHubCards(opts: { limit: number } & VideoFilter): Promise<HubCard[]> {
  const rows = await db()
    .select({
      id: videos.id, status: videos.status, uploadStatus: videos.uploadStatus, error: videos.error,
      durationSec: videos.durationSec, publishAt: videos.publishAt, assets: videos.assets,
      youtubeVideoId: videos.youtubeVideoId, youtubeShortId: videos.youtubeShortId,
      meta: sql<VideoCardMeta | null>`case when ${videos.meta} is null then null else jsonb_build_object(
        'title', ${videos.meta}->'title', 'shortTitle', ${videos.meta}->'shortTitle',
        'yt', ${videos.meta}->'yt', 'compilation', ${videos.meta}->'compilation', 'shortClip', ${videos.meta}->'shortClip') end`,
      progress: sql<VideoProgress | null>`case when ${videos.status} = 'rendering' then ${videos.progress} else null end`,
      chapterNo: chapters.number, chapterTitle: chapters.title, seriesTitle: series.title, episodeChapters: series.episodeChapters, channel: series.channel,
      seriesId: series.id, isAutopilot: series.autopilot,
      publishTitle: sql<string | null>`${videos.meta}->>'title'`,
      thumbText: sql<string | null>`${videos.meta}->>'thumbnailText'`,
      hasMetadataIssues: sql<boolean>`jsonb_array_length(coalesce(${videos.meta}->'metadataIssues', '[]'::jsonb)) > 0`,
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(videoWhere(opts))
    .orderBy(desc(videos.id))
    .limit(opts.limit);

  return rows.map(({ seriesId, isAutopilot, publishTitle, thumbText, hasMetadataIssues, ...row }) => ({
    ...toVideoCard(row),
    seriesId,
    isAutopilot,
    publishTitle,
    thumbText,
    hasExport: Boolean(row.assets["long.mp4"]),
    metadataPending: hasMetadataIssues && !row.youtubeVideoId,
  }));
}

/** Phần `meta` mà thẻ video thật sự dùng — xem jsonb_build_object trong videoCards. */
export type VideoCardMeta = Pick<VideoMeta, "title" | "shortTitle" | "yt" | "compilation" | "shortClip">;

export type VideoCardRow = {
  id: number; status: Video["status"]; uploadStatus: Video["uploadStatus"]; error: string | null;
  durationSec: number | null; publishAt: Date | null; assets: Record<string, number>;
  youtubeVideoId: string | null; youtubeShortId: string | null;
  meta: VideoCardMeta | null; progress: VideoProgress | null;
  chapterNo: number; chapterTitle: string; seriesTitle: string; episodeChapters: number; channel: string;
};

/** Dòng truy vấn → thẻ hiện trên trang. Thuần, để test được mà không cần DB. */
export function toVideoCard({ episodeChapters, meta, progress, assets, ...v }: VideoCardRow): VideoCard {
  const cover = coverOf(assets);
  return {
    id: v.id,
    status: v.status,
    uploadStatus: v.uploadStatus,
    error: v.error,
    durationSec: v.durationSec,
    publishAt: v.publishAt?.toISOString() ?? null,
    hasThumb: Boolean(cover),
    thumbFile: cover?.file ?? "thumbnail.jpg",
    thumbVersion: cover?.version ?? null,
    ytThumb: meta?.yt?.thumb ?? null,
    ytPrivacy: meta?.yt?.privacy ?? null,
    youtubeVideoId: v.youtubeVideoId,
    youtubeShortId: v.youtubeShortId,
    compilation: meta?.compilation ? { from: meta.compilation.from, to: meta.compilation.to, episodeNo: meta.compilation.episode ? (meta.compilation.episodeNo ?? null) : null } : null,
    internal: episodeChapters > 0 && !meta?.compilation && !meta?.shortClip && !v.youtubeVideoId,
    shortClip: meta?.shortClip ? { title: meta.shortTitle || meta.title, score: meta.shortClip.scoreTitle } : null,
    chapterNo: v.chapterNo,
    chapterTitle: v.chapterTitle,
    seriesTitle: v.seriesTitle,
    channel: v.channel,
    ...(v.status === "rendering" ? liveSummary(progress) : { live: null, pct: null }),
  };
}

/** Số video chờ duyệt / lỗi mỗi nhóm hiện ở "Việc cần làm". */
const TODO_GROUP_LIMIT = 8;
/** Lấy dư để sau khi tách nhóm (`splitTodoVideos`) mỗi nhóm vẫn đủ `TODO_GROUP_LIMIT`. */
const TODO_FETCH_HEADROOM = 4;
const TODO_VIDEO_FETCH = TODO_GROUP_LIMIT * TODO_FETCH_HEADROOM;

/** Việc đang chờ người dùng: chương chờ duyệt, video chờ duyệt/giữ lại, video lỗi/upload lỗi. */
export async function todo(channel: string | null = null) {
  // Lọc theo kênh đang xem; "Tất cả" bỏ kênh ẩn (tu tiên) — trước đây hiện cả lỗi truyện tu tiên đã ẩn.
  const own = visibleChannelFilter(channel);
  const [drafts, attention] = await Promise.all([
    db()
      .select({ id: chapters.id, number: chapters.number, title: chapters.title, seriesTitle: series.title })
      .from(chapters)
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(eq(chapters.status, "draft"), own))
      .orderBy(desc(chapters.updatedAt))
      .limit(TODO_GROUP_LIMIT),
    db()
      .select({ id: videos.id, status: videos.status, uploadStatus: videos.uploadStatus, error: videos.error, uploadError: videos.uploadError, youtubeVideoId: videos.youtubeVideoId, chapterNo: chapters.number, chapterTitle: chapters.title, seriesTitle: series.title })
      .from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(sql`(${videos.status} in ('failed', 'awaiting_approval', 'held') or ${videos.uploadStatus} = 'failed')`, own))
      .orderBy(desc(videos.id))
      .limit(TODO_VIDEO_FETCH),
  ]);
  const { review, broken } = splitTodoVideos(attention, TODO_GROUP_LIMIT);
  return { drafts, review, broken };
}

/** Đếm nhanh cho dòng số liệu đầu trang. */
export async function counters(channel: string | null = null) {
  const own = visibleChannelFilter(channel);
  const [[row], [{ drafts }]] = await Promise.all([
    db()
      .select({
        rendering: sql<number>`count(*) filter (where ${videos.status} in ('queued','rendering'))`.mapWith(Number),
        building: sql<number>`count(*) filter (where ${videos.status} = 'rendering')`.mapWith(Number),
        waiting: sql<number>`count(*) filter (where ${videos.status} = 'queued')`.mapWith(Number),
        review: sql<number>`count(*) filter (where ${videos.status} in ('awaiting_approval','held'))`.mapWith(Number),
        ready: sql<number>`count(*) filter (where ${videos.status} = 'ready')`.mapWith(Number),
        scheduled: sql<number>`count(*) filter (where ${videos.uploadStatus} = 'scheduled' and ${videos.publishAt} > now())`.mapWith(Number),
        published: sql<number>`count(*) filter (where ${videos.status} = 'published')`.mapWith(Number),
      })
      .from(videos)
      .innerJoin(chapters, eq(chapters.id, videos.chapterId))
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(own),
    db()
      .select({ drafts: count() })
      .from(chapters)
      .innerJoin(series, eq(series.id, chapters.seriesId))
      .where(and(eq(chapters.status, "draft"), own)),
  ]);
  return { ...row, drafts };
}
