import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { aiUsage, appSettings, chapters, crewJobs, series, videos } from "@/db/schema";
import { LAYOUT_KEY, LAYOUT_KEY_H, mergeLayout, pickSubPositions, type Pos } from "./layout";
import { configuredImageModel, containingCompilation, pickImageModel, seriesVoiceStyle, type CompilationRef } from "./derive";
import { JOB_ROUTES_KEY, normalizeJobOverrides, resolveJobChain } from "@/lib/ai/job-routing";
import { IMAGE_ROUTING_KEY, normalizeImageRouting } from "@/lib/ai/routing";
import { assetUrl } from "@/lib/asset-url";
import { quotaDay } from "@/lib/ai/usage";
import { INSIGHT_MAX_AGE_DAYS, scannedWithin, TRENDS_KEY, type TrendsData } from "@/lib/trends";
import { availableProviders } from "@/lib/ai";
import { CLI_STATUS_KEY, withCliStatus, type CliStatus } from "@/lib/ai/cli-status";
import { applySecrets, secretsFresh } from "@/lib/secrets";
import { SECRETS_KEY } from "@/lib/secret-keys";
import { parseYoutubeAuth, YT_KEY, ytKey } from "@/lib/youtube";
import type { FlowData, TrendsView } from "./model";
import { normalizeMeta, normalizeProgress } from "./progress";
import { narratorKindOf } from "./tts-used";
import { isLifeStory } from "@/lib/story/life";
import { isHistoryStory } from "@/lib/story/history";
import { longAssetIdOf } from "@/lib/video-review";
import { NARRATORS_KEY, narratorsOf } from "@/lib/tts/vieneu-voices";
import { isFootballStory } from "@/lib/football/football-story";
import { readFootballReviews } from "@/../pipeline/football-review";
import { VIDIQ_STATS_KEY, type VidiqStats } from "@/lib/vidiq-stats";

/** Rút gọn kết quả quét xu hướng cho màn flow (không gửi dữ liệu thô). */
function trendsView(t: TrendsData | null): TrendsView | null {
  if (!t) return null;
  const i = t.insights;
  return {
    scannedAt: t.scannedAt,
    fresh: scannedWithin(t, INSIGHT_MAX_AGE_DAYS),
    summary: i?.summary ?? "",
    hotTopics: (i?.hotTopics ?? []).slice(0, 5).map((x) => ({ topic: x.topic, why: x.why })),
    titlePatterns: (i?.titlePatterns ?? []).slice(0, 5),
    risingKeywords: (i?.risingKeywords ?? []).slice(0, 8),
  };
}

/** Id danh sách phát của bộ truyện trong giá trị `yt_playlists`; chưa có → null. */
function playlistOf(saved: unknown, seriesId: number): string | null {
  const id = typeof saved === "object" && saved !== null ? (saved as Record<string, unknown>)[String(seriesId)] : null;
  return typeof id === "string" && id ? id : null;
}

/** Truy vấn các bản gộp có chứa video chương này (lọc ở DB bằng jsonb). */
const compilationRows = (videoId: number) =>
  db()
    .select({ id: videos.id, meta: videos.meta, status: videos.status, youtubeVideoId: videos.youtubeVideoId })
    .from(videos)
    .where(sql`${videos.meta}->'compilation'->'videoIds' @> ${JSON.stringify([videoId])}::jsonb`);

/** Chọn bản gộp mới nhất bằng hàm thuần. */
function compilationOf(videoId: number, rows: Awaited<ReturnType<typeof compilationRows>>): CompilationRef | null {
  const refs = rows.flatMap((r) =>
    r.meta?.compilation
      ? [{ id: r.id, from: r.meta.compilation.from, to: r.meta.compilation.to, videoIds: r.meta.compilation.videoIds, youtubeVideoId: r.youtubeVideoId, status: r.status }]
      : [],
  );
  return containingCompilation(videoId, refs);
}

/** app_settings lưu id danh sách phát YouTube theo bộ truyện: { [seriesId]: playlistId } (pipeline/playlist.ts ghi). */
const PLAYLISTS_KEY = "yt_playlists";

/** Mọi khoá app_settings màn flow cần — đọc MỘT lần thay vì 7 truy vấn riêng. */
export const SETTING_KEYS = [NARRATORS_KEY, VIDIQ_STATS_KEY, SECRETS_KEY, YT_KEY, JOB_ROUTES_KEY, IMAGE_ROUTING_KEY, CLI_STATUS_KEY, TRENDS_KEY, LAYOUT_KEY, LAYOUT_KEY_H, PLAYLISTS_KEY];

/**
 * Dữ liệu màn flow + bố cục đã lưu. Đúng 2 vòng tới DB: (1) video + chương + truyện + tóm tắt chương trước;
 * (2) một lô gồm toàn bộ app_settings cần, các bản gộp, lượt dùng ảnh — gửi chung một request HTTP.
 */
export async function loadFlowPage(
  videoId: number,
): Promise<{
  radioEditor: boolean;
  data: FlowData;
  layout: ReturnType<typeof mergeLayout>;
  layoutH: ReturnType<typeof mergeLayout>;
  subLayout: Record<string, Pos>;
  subLayoutH: Record<string, Pos>;
  longAssetId: number | null;
} | null> {
  const prev = alias(chapters, "prev_chapter");
  const [row] = await db()
    .select({ v: videos, c: chapters, s: series, prevSummary: prev.summary })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .leftJoin(prev, and(eq(prev.seriesId, chapters.seriesId), eq(prev.number, sql`${chapters.number} - 1`)))
    .where(eq(videos.id, videoId));
  if (!row) return null;
  const { v, c, s } = row;
  const progress = normalizeProgress(v.progress);
  // The renderer resets steps on every run, including GitHub reruns that reuse the same URL.
  const starts = Object.values(progress.steps).map(step => Date.parse(step?.startedAt ?? "")).filter(Number.isFinite);
  const renderStartedAt = starts.length ? new Date(Math.min(...starts)) : null;
  const tracked = progress.steps.images?.model;
  const [settingRows, compRows, usage, renderCrew] = await Promise.all([
    db().select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(inArray(appSettings.key, [...SETTING_KEYS, ytKey(s.channel)])),
    compilationRows(v.id),
    // Pipeline chưa ghi model ảnh (video cũ) thì suy từ lượt dùng trong ngày render; đã ghi thì lô này trả rỗng.
    db()
      .select({ model: aiUsage.model, calls: aiUsage.calls })
      .from(aiUsage)
      .where(tracked ? sql`false` : eq(aiUsage.day, quotaDay(v.updatedAt))),
    v.runUrl && renderStartedAt ? db().selectDistinctOn([crewJobs.role], {
      role: crewJobs.role, attempt: crewJobs.attempt, status: crewJobs.status, model: crewJobs.model, summary: crewJobs.summary,
    }).from(crewJobs).where(and(eq(crewJobs.videoId, v.id), eq(crewJobs.runUrl, v.runUrl), gte(crewJobs.startedAt, renderStartedAt),
      inArray(crewJobs.role, ["director", "film-editor", "qc"]))).orderBy(crewJobs.role, desc(crewJobs.id)) : [],
  ]);
  const setting = Object.fromEntries(settingRows.map((r) => [r.key, r.value]));
  if (process.env.DATABASE_URL && !secretsFresh()) applySecrets(setting[SECRETS_KEY]);
  const jobOverrides = normalizeJobOverrides(setting[JOB_ROUTES_KEY] ?? null);
  const cli = (setting[CLI_STATUS_KEY] ?? {}) as CliStatus;
  // Kênh của bộ truyện này (kênh phụ: "youtube:<khoá>").
  // Trang chỉ cần biết đã nối kênh chưa — token hỏng/không giải mã được (SECRETS_KEY khác) không được làm sập cả trang.
  const yt = (() => { try { return parseYoutubeAuth(setting[ytKey(s.channel)]); } catch { return null; } })();
  const trends = (setting[TRENDS_KEY] as TrendsData | undefined) ?? null;
  const compiledInto = compilationOf(v.id, compRows);
  const content = c.content.trim();
  const reviews = isFootballStory(s) ? await readFootballReviews([v.id]) : null;
  const approvalExpired = reviews?.get(v.id)?.expired ?? false;

  const data: FlowData = {
    renderCrew,
    video: {
      id: v.id,
      status: v.status,
      error: v.error,
      runUrl: v.runUrl,
      publishAt: v.publishAt?.toISOString() ?? null,
      durationSec: v.durationSec,
      youtubeUrl: v.youtubeUrl,
      meta: normalizeMeta(v.meta),
      files: Object.fromEntries(Object.entries(v.assets).map(([f, assetId]) => [f, assetUrl(v.id, f, assetId)])),
      thumbnailId: v.assets["thumbnail.jpg"] ?? null,
      createdAt: v.createdAt.toISOString(),
      updatedAt: v.updatedAt.toISOString(),
      progress,
      uploadStatus: v.uploadStatus,
      uploadError: v.uploadError,
      youtubeVideoId: v.youtubeVideoId,
      youtubeShortId: v.youtubeShortId,
    },
    chapter: {
      id: c.id,
      number: c.number,
      title: c.title,
      words: content ? content.split(/\s+/).length : 0,
      content,
      outline: c.outline,
      approvedAt: c.updatedAt.toISOString(),
    },
    series: {
      id: s.id,
      title: s.title,
      genre: s.genre,
      approvalExpired,
      bibleExcerpt: s.bible.slice(0, 600),
      voiceStyle: seriesVoiceStyle(s.voiceStyle, s.channel),
      ttsVoice: s.ttsVoice,
      life: isLifeStory(s),
      narratorKind: narratorKindOf({ life: isLifeStory(s), history: isHistoryStory(s) }),
      narrators: narratorsOf(setting[NARRATORS_KEY], s.id),
      makeShort: s.makeShort,
      autoPublish: s.autoPublish,
    },
    prevSummary: row.prevSummary || null,
    youtube: { connected: Boolean(yt), channel: yt?.channel ?? null, channelKey: s.channel, playlistId: playlistOf(setting[PLAYLISTS_KEY], s.id) },
    vidiq: v.youtubeVideoId ? ((setting[VIDIQ_STATS_KEY] as VidiqStats | undefined)?.videos[v.youtubeVideoId] ?? null) : null,
    vidiqAt: (setting[VIDIQ_STATS_KEY] as VidiqStats | undefined)?.at ?? null,
    trends: trendsView(trends),
    compiledInto,
    ai: {
      image: pickImageModel({ tracked, usage, configured: configuredImageModel(normalizeImageRouting(setting[IMAGE_ROUTING_KEY]), Boolean(process.env.CODEX_AUTH_JSON || process.env.CODEX_TEXT_AUTH_JSON)) }),
      text: {
        writer: resolveJobChain("writer", jobOverrides).routes,
        seo: resolveJobChain("seo", jobOverrides).routes,
        scenePrompts: resolveJobChain("scene-prompts", jobOverrides).routes,
        trendAnalyst: resolveJobChain("trend-analyst", jobOverrides).routes,
      },
      available: withCliStatus(availableProviders(), cli),
    },
  };

  return {
    data,
    radioEditor: isLifeStory(s),
    layout: mergeLayout(setting[LAYOUT_KEY]),
    layoutH: mergeLayout(setting[LAYOUT_KEY_H], "h"),
    subLayout: pickSubPositions(setting[LAYOUT_KEY]),
    subLayoutH: pickSubPositions(setting[LAYOUT_KEY_H]),
    longAssetId: longAssetIdOf(v.assets),
  };
}

/** Dữ liệu màn flow (không kèm bố cục) — cho API / luồng SSE. */
export async function loadFlowData(videoId: number): Promise<FlowData | null> {
  return (await loadFlowPage(videoId))?.data ?? null;
}
