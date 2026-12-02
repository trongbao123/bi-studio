// Research (spec §9, §12): theo dõi kênh đối thủ của từng kênh → video mới 7 ngày vượt trung vị kênh ≥3 lần
// ("outlier") → Grok chat có tìm kiếm (OAuth, model `GROK_CHAT_MODEL`) tóm lý do + đề xuất 3 đề tài/tiêu đề, lùi
// sang AI dự phòng (`crewRoutes("researcher")`) khi Grok lỗi/hết lượt/thiếu token → ghi 1 lượt `crew_jobs(researcher)`.
// File gọi I/O (DB, YouTube Data API v3, AI) qua `deps` tiêm được — không phải policy/util thuần (xem `../../src/lib/crew/research.ts`).
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { grokChat } from "@/lib/ai/grok";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { TextProvider } from "@/lib/ai/types";
import type { ChannelId } from "@/lib/crew/channel-style";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { medianViews, outliers } from "@/lib/crew/research";
import { recordYoutubeUnits } from "@/lib/yt-units";
import type { YtOp } from "@/lib/limits";
import { saveSecret } from "@/lib/secrets";
import { CrewRecorder } from "../crew";

/** Một video đã lấy về (thống kê + ngày đăng) của kênh đối thủ `channelId`. */
export type CompetitorVideoRow = { videoId: string; title: string; views: number; publishedAt: Date };

/** Video đối thủ bị gắn "outlier" (spec §9), kèm kênh và trung vị dùng để xét. */
export type FlaggedOutlier = CompetitorVideoRow & { channelId: string; channelMedian: number };

/** Hạt giống tra `channelId` lần đầu cho một kênh đối thủ chưa có id lưu sẵn. */
type CompetitorSeed = { kind: "video"; videoId: string } | { kind: "search"; query: string };

/**
 * Đối thủ mặc định theo kênh (nhật ký 1/12/2026 — chủ kênh gợi ý): lịch sử theo Thanh Pahm (video mẫu đã có
 * link) + kênh Nhật về trận Lữ Thuận 1904 (tra bằng tìm kiếm, có thể không ra); chuyện đời theo Tiểu Hồ Review.
 */
const COMPETITOR_SEEDS: Record<ChannelId, CompetitorSeed[]> = {
  "lich-su": [
    { kind: "video", videoId: "x3uzysRcHdc" },
    { kind: "search", query: "旅順 1904" },
  ],
  "chuyen-doi": [{ kind: "search", query: "Tiểu Hồ Review" }],
};

/** Đề tài/tiêu đề đề xuất + lý do outlier — kết quả Grok chat (hoặc AI dự phòng) trả về. */
export type ResearchProposal = { insight: string; proposals: { title: string; topic: string }[] };

const PROPOSAL_COUNT = 3;
const proposalSchema = z.object({
  insight: z.string(),
  proposals: z.array(z.object({ title: z.string(), topic: z.string() })).length(PROPOSAL_COUNT),
});

/** Phần phụ thuộc gọi I/O thật — tiêm được để test dùng bản giả, không chạm DB/YouTube/AI thật. */
export type ResearchDeps = {
  /** Danh sách channelId đối thủ đã lưu cho kênh — rỗng = chưa tra/chưa lưu. */
  loadCompetitorIds: (channel: ChannelId) => Promise<string[]>;
  /** Lưu lại channelId đã tra được, để lượt sau không tốn `search` unit (100/lượt) tra lại. */
  saveCompetitorIds: (channel: ChannelId, ids: string[]) => Promise<void>;
  /** Tra `channelId` từ 1 video mẫu (ví dụ link kênh Thanh Pahm) — `null` = không tra được, không chặn lượt chạy. */
  resolveChannelIdFromVideo: (videoId: string) => Promise<string | null>;
  /** Tra `channelId` từ từ khoá (kênh chưa biết id, chỉ biết tên/chủ đề) — `null` = không tra được. */
  resolveChannelIdFromSearch: (query: string) => Promise<string | null>;
  /** Tối đa `limit` video mới nhất của một kênh đối thủ (thống kê view + ngày đăng), mới nhất trước. */
  recentUploads: (channelId: string, limit: number) => Promise<CompetitorVideoRow[]>;
  /** Tóm lý do outlier + đề xuất 3 đề tài/tiêu đề — Grok chat có tìm kiếm, lùi AI dự phòng khi lỗi (xem `proposeTopics`). */
  proposeTopics: (input: ProposeTopicsInput) => Promise<ResearchProposal>;
  recorder: CrewRecorder;
};

/** Số video gần nhất lấy về mỗi kênh đối thủ để tính trung vị — đủ mẫu ổn định, không tốn nhiều unit `videosList`. */
const UPLOADS_WINDOW = 15;
/** Chỉ xét video đăng trong 7 ngày gần nhất làm ứng viên outlier (spec §9: "mỗi ngày lấy video mới"). */
const RECENT_DAYS = 7;
const MS_PER_DAY = 86_400_000;

function isWithinDays(date: Date, now: Date, days: number): boolean {
  return now.getTime() - date.getTime() <= days * MS_PER_DAY;
}

/** Đã có id lưu sẵn thì dùng ngay; chưa có thì tra từng hạt giống của kênh — hạt giống không tra được chỉ bỏ, không chặn lượt chạy (ruling task-18). */
async function ensureCompetitorIds(channel: ChannelId, deps: ResearchDeps): Promise<string[]> {
  const saved = await deps.loadCompetitorIds(channel);
  if (saved.length > 0) return saved;
  const resolved: string[] = [];
  for (const seed of COMPETITOR_SEEDS[channel]) {
    const id = seed.kind === "video" ? await deps.resolveChannelIdFromVideo(seed.videoId).catch(() => null) : await deps.resolveChannelIdFromSearch(seed.query).catch(() => null);
    if (id) resolved.push(id);
    else console.warn(`⚠ Research (${channel}): không tra được channelId đối thủ (${seed.kind === "video" ? seed.videoId : seed.query}) — bỏ, không chặn lượt này.`);
  }
  if (resolved.length > 0) await deps.saveCompetitorIds(channel, resolved).catch(() => {});
  return resolved;
}

/** Video outlier của mọi kênh đối thủ trong `competitorIds`, kênh nào chưa lấy được video (0 video) thì bỏ qua, không chặn kênh khác. */
async function flagOutliers(competitorIds: string[], now: Date, deps: ResearchDeps): Promise<FlaggedOutlier[]> {
  const flagged: FlaggedOutlier[] = [];
  for (const channelId of competitorIds) {
    const uploads = await deps.recentUploads(channelId, UPLOADS_WINDOW);
    if (uploads.length === 0) continue;
    const channelMedian = medianViews(uploads.map((video) => video.views));
    const recent = uploads.filter((video) => isWithinDays(video.publishedAt, now, RECENT_DAYS)).map((video) => ({ ...video, channelMedian }));
    for (const video of outliers(recent)) flagged.push({ ...video, channelId });
  }
  return flagged;
}

type ProposeTopicsInput = { channel: ChannelId; outliers: FlaggedOutlier[]; textProvider: TextProvider };

const RESEARCH_SYSTEM_PROMPT =
  'Bạn là Research của đoàn phim AI — đọc video đối thủ đang vượt trội (outlier), tóm lý do ngắn (đề tài, tiêu đề, thumbnail, thời lượng) và đề xuất ĐÚNG 3 đề tài/tiêu đề mới cho kênh. Trả JSON đúng khuôn {"insight":"...","proposals":[{"title":"...","topic":"..."}]} (đúng 3 phần tử proposals).';

function outlierSummaryLine(video: FlaggedOutlier): string {
  const times = (video.views / video.channelMedian).toFixed(1);
  return `- "${video.title}" (kênh ${video.channelId}): ${video.views} view, trung vị kênh ${Math.round(video.channelMedian)} (x${times})`;
}

/** Bắt phần `{...}` đầu tiên trong văn bản Grok trả — model có thể kèm lời dẫn trước/sau khối JSON. */
function parseJsonLoose(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return undefined;
    try {
      return JSON.parse(match[0]);
    } catch {
      return undefined;
    }
  }
}

/** Model chat của Grok dùng cho Research (có tìm kiếm web/X) — khác model vẽ ảnh (`grokImage`). */
const GROK_CHAT_MODEL = "grok-4.7";

/** Token Grok vừa làm mới trong lúc chat — lưu lại đúng chỗ `GROK_AUTH_JSON` đã lưu (giống `pipeline/images.ts`), để lượt sau (chat hoặc vẽ ảnh) dùng ngay token mới, không làm mới lại. */
async function saveGrokAuthRefresh(fresh: string): Promise<void> {
  process.env.GROK_AUTH_JSON = fresh;
  await saveSecret("GROK_AUTH_JSON", fresh).catch((e: unknown) => console.warn("⚠ Không lưu được token Grok mới:", e instanceof Error ? e.message : e));
}

/**
 * Tóm lý do outlier + đề xuất 3 đề tài/tiêu đề: thử Grok chat có tìm kiếm trước (thiếu `GROK_AUTH_JSON` hoặc
 * lỗi/hết lượt) → lùi sang AI dự phòng của vai `researcher` (chuỗi `crewRoutes`, không tìm kiếm trực tiếp —
 * xem ruling task-18). Lỗi parse JSON của Grok cũng tính là lỗi, lùi AI dự phòng.
 */
export async function proposeTopics(o: ProposeTopicsInput): Promise<ResearchProposal> {
  const summary = o.outliers.map(outlierSummaryLine).join("\n");
  const prompt = `Kênh ${o.channel}. Video đối thủ vượt trội trong ${RECENT_DAYS} ngày qua:\n${summary}`;
  const authJson = process.env.GROK_AUTH_JSON;
  if (authJson) {
    try {
      const text = await grokChat({ authJson, system: RESEARCH_SYSTEM_PROMPT, prompt, model: GROK_CHAT_MODEL, onRefresh: saveGrokAuthRefresh });
      const parsed = proposalSchema.safeParse(parseJsonLoose(text));
      if (parsed.success) return parsed.data;
      console.warn("⚠ Research: Grok chat trả JSON không đúng khuôn — lùi AI dự phòng.");
    } catch (e) {
      console.warn(`⚠ Research: Grok chat lỗi (${e instanceof QuotaExhaustedError ? "hết lượt" : "lỗi khác"}) — lùi AI dự phòng:`, e instanceof Error ? e.message : e);
    }
  }
  const routes = crewRoutes("researcher", await loadCrewOverrides().catch(() => ({})));
  return o.textProvider.generateJson({ system: RESEARCH_SYSTEM_PROMPT, prompt, schema: proposalSchema, routes, tier: "cheap" });
}

const COMPETITORS_KEY = "competitors";
type CompetitorsSetting = Partial<Record<ChannelId, string[]>>;

async function readCompetitorsSetting(): Promise<CompetitorsSetting> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, COMPETITORS_KEY)).catch(() => []);
  const value = row?.value;
  return typeof value === "object" && value !== null ? (value as CompetitorsSetting) : {};
}

async function defaultLoadCompetitorIds(channel: ChannelId): Promise<string[]> {
  const value = await readCompetitorsSetting();
  return Array.isArray(value[channel]) ? value[channel]! : [];
}

async function defaultSaveCompetitorIds(channel: ChannelId, ids: string[]): Promise<void> {
  const value: CompetitorsSetting = { ...(await readCompetitorsSetting()), [channel]: ids };
  await db().insert(appSettings).values({ key: COMPETITORS_KEY, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

const YOUTUBE_DATA_API = "https://www.googleapis.com/youtube/v3";

/**
 * Gọi YouTube Data API v3 bằng khoá công khai (`YOUTUBE_API_KEY`) — khác OAuth per-channel ở `src/lib/youtube.ts`
 * (kênh đối thủ không phải kênh mình, không có token). Thiếu khoá → `null` (không chặn lượt chạy, giống `scanTrendsDaily`
 * kiểm `VIDIQ_API_KEY`). Luôn ghi unit đã dùng (`recordYoutubeUnits`) để Studio thấy đúng hạn mức còn lại.
 */
async function callYoutubeDataApi<T>(path: string, params: Record<string, string>, op: YtOp): Promise<T | null> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  const url = new URL(`${YOUTUBE_DATA_API}/${path}`);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  url.searchParams.set("key", key);
  const res = await fetch(url.toString()).catch(() => null);
  await recordYoutubeUnits(op).catch(() => {});
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as T | null;
}

type VideosListBody = { items?: { id?: string; snippet?: { channelId?: string; title?: string; publishedAt?: string }; statistics?: { viewCount?: string } }[] };

async function defaultResolveChannelIdFromVideo(videoId: string): Promise<string | null> {
  const body = await callYoutubeDataApi<VideosListBody>("videos", { part: "snippet", id: videoId }, "videosList");
  return body?.items?.[0]?.snippet?.channelId ?? null;
}

type SearchListBody = { items?: { id?: { channelId?: string } }[] };

async function defaultResolveChannelIdFromSearch(query: string): Promise<string | null> {
  const body = await callYoutubeDataApi<SearchListBody>("search", { part: "snippet", type: "channel", maxResults: "1", q: query }, "search");
  return body?.items?.[0]?.id?.channelId ?? null;
}

type ChannelsListBody = { items?: { contentDetails?: { relatedPlaylists?: { uploads?: string } } }[] };
type PlaylistItemsListBody = { items?: { contentDetails?: { videoId?: string } }[] };

/** Video mới nhất của một kênh: `channels.list` lấy playlist "uploads" → `playlistItems.list` lấy id video → `videos.list` lấy tiêu đề/view/ngày đăng. */
async function defaultRecentUploads(channelId: string, limit: number): Promise<CompetitorVideoRow[]> {
  const channelBody = await callYoutubeDataApi<ChannelsListBody>("channels", { part: "contentDetails", id: channelId }, "channelsList");
  const uploadsPlaylist = channelBody?.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylist) return [];
  const itemsBody = await callYoutubeDataApi<PlaylistItemsListBody>("playlistItems", { part: "contentDetails", playlistId: uploadsPlaylist, maxResults: String(limit) }, "playlistItemsList");
  const videoIds = (itemsBody?.items ?? []).map((item) => item.contentDetails?.videoId).filter((id): id is string => Boolean(id));
  if (videoIds.length === 0) return [];
  const videosBody = await callYoutubeDataApi<VideosListBody>("videos", { part: "snippet,statistics", id: videoIds.join(",") }, "videosList");
  return (videosBody?.items ?? [])
    .filter((item): item is { id: string; snippet: { title: string; publishedAt: string }; statistics?: { viewCount?: string } } => Boolean(item.id && item.snippet?.title && item.snippet?.publishedAt))
    .map((item) => ({ videoId: item.id, title: item.snippet.title, views: Number(item.statistics?.viewCount ?? 0), publishedAt: new Date(item.snippet.publishedAt) }));
}

function defaultResearchDeps(recorder: CrewRecorder): ResearchDeps {
  return {
    loadCompetitorIds: defaultLoadCompetitorIds,
    saveCompetitorIds: defaultSaveCompetitorIds,
    resolveChannelIdFromVideo: defaultResolveChannelIdFromVideo,
    resolveChannelIdFromSearch: defaultResolveChannelIdFromSearch,
    recentUploads: defaultRecentUploads,
    proposeTopics,
    recorder,
  };
}

export type RunResearchInput = { channel: ChannelId; textProvider: TextProvider; recorder?: CrewRecorder; deps?: Partial<Omit<ResearchDeps, "recorder">> };

/**
 * Theo dõi đối thủ (vai `researcher`, spec §9): video mới 7 ngày của các kênh đối thủ của `channel` vượt trung
 * vị kênh ≥3 lần → "outlier" → Grok chat (có tìm kiếm) tóm lý do + đề xuất 3 đề tài/tiêu đề, lùi AI dự phòng khi
 * Grok lỗi. Ghi 1 lượt `crew_jobs(researcher)`; chưa tra được kênh đối thủ nào hoặc không có outlier thì `skip`/`done`
 * tương ứng — không bao giờ ném ra ngoài (job daily gọi và chỉ cảnh báo khi lỗi, xem `pipeline/daily.ts`).
 */
export async function runResearch(o: RunResearchInput): Promise<void> {
  const recorder = o.recorder ?? new CrewRecorder();
  const deps: ResearchDeps = { ...defaultResearchDeps(recorder), ...o.deps, recorder };
  const job = await deps.recorder.start("researcher", {});
  try {
    const competitorIds = await ensureCompetitorIds(o.channel, deps);
    if (competitorIds.length === 0) {
      await job.skip(`Chưa tra được channelId đối thủ nào cho kênh ${o.channel}`);
      return;
    }
    const flagged = await flagOutliers(competitorIds, new Date(), deps);
    if (flagged.length === 0) {
      await job.done({ summary: `Không có video outlier trong ${RECENT_DAYS} ngày (${competitorIds.length} kênh đối thủ)`, output: { outliers: [] } });
      return;
    }
    const proposal = await deps.proposeTopics({ channel: o.channel, outliers: flagged, textProvider: o.textProvider });
    await job.done({ summary: proposal.insight, output: { outliers: flagged, proposal } });
  } catch (e) {
    await job.fail(e);
  }
}
