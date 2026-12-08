// Research (spec §9, §12): theo dõi kênh đối thủ của từng kênh → video mới 7 ngày vượt trung vị kênh ≥3 lần
// ("outlier") → Grok chat có tìm kiếm (OAuth, model `GROK_CHAT_MODEL`) tóm lý do + đề xuất 3 đề tài/tiêu đề, lùi
// sang AI dự phòng (`crewRoutes("researcher")`) khi Grok lỗi/hết lượt/thiếu token → ghi 1 lượt `crew_jobs(researcher)`.
// Đọc YouTube Data API v3 bằng CHÍNH access token OAuth của kênh (`channelToken`, scope `youtube.force-ssl` đã có) —
// đọc dữ liệu công khai của kênh đối thủ không cần token khác, không cần thêm khoá nào.
// File gọi I/O (DB, YouTube Data API v3, AI) qua `deps` tiêm được — không phải policy/util thuần (xem `../../src/lib/crew/research.ts`).
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { grokChat } from "@/lib/ai/grok";
import { saveGrokAuthRefresh, withGrokAuth } from "@/lib/ai/grok-auth";
import type { TextProvider } from "@/lib/ai/types";
import type { ChannelId } from "@/lib/crew/channel-style";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { medianViews, outliers } from "@/lib/crew/research";
import type { YtOp } from "@/lib/limits";
import { channelToken } from "@/lib/youtube";
import { recordYoutubeUnits } from "@/lib/yt-units";
import { CrewRecorder } from "../crew";
import { vnDay } from "../episode-plan";

/** Một video đã lấy về (thống kê + ngày đăng) của kênh đối thủ `channelId`. */
export type CompetitorVideoRow = { videoId: string; title: string; views: number; publishedAt: Date };

/** Video đối thủ bị gắn "outlier" (spec §9), kèm kênh và trung vị dùng để xét. */
export type FlaggedOutlier = CompetitorVideoRow & { channelId: string; channelMedian: number };

/**
 * Hạt giống tra `channelId` lần đầu cho một kênh đối thủ chưa có id lưu sẵn. `video`: tra từ 1 video CỦA ĐÚNG
 * kênh đó (đáng tin, luôn tự lưu). `search`: tra bằng từ khoá (có thể trúng nhầm kênh) — chỉ tự lưu khi
 * `autoSave`; không thì chỉ dùng để BÁO ứng viên, chờ chủ kênh xác nhận (không tự thêm vào danh sách theo dõi).
 */
type CompetitorSeed = { kind: "video"; key: string; videoId: string } | { kind: "search"; key: string; query: string; autoSave: boolean };

/**
 * Đối thủ mặc định theo kênh (nhật ký 1/12/2026 — chủ kênh gợi ý): lịch sử theo Thanh Pahm (video mẫu đã có
 * link, tra chắc) + kênh Nhật về trận Lữ Thuận 1904 (CHƯA có video mẫu nào biết trước trong repo/spec — chỉ tra
 * bằng từ khoá, độ tin thấp, không tự lưu); chuyện đời theo Tiểu Hồ Review (đúng như spec §9 ghi, tra bằng từ khoá nhưng đủ đặc trưng để tự lưu).
 */
const COMPETITOR_SEEDS: Record<ChannelId, CompetitorSeed[]> = {
  "lich-su": [
    { kind: "video", key: "thanh-pahm", videoId: "x3uzysRcHdc" },
    { kind: "search", key: "lu-thuan-1904", query: "旅順 1904", autoSave: false },
  ],
  "chuyen-doi": [{ kind: "search", key: "tieu-ho-review", query: "Tiểu Hồ Review", autoSave: true }],
};

/** Đề tài/tiêu đề đề xuất + lý do outlier — kết quả Grok chat (hoặc AI dự phòng) trả về. */
export type ResearchProposal = { insight: string; proposals: { title: string; topic: string }[] };

const PROPOSAL_COUNT = 3;
const proposalSchema = z.object({
  insight: z.string(),
  proposals: z.array(z.object({ title: z.string(), topic: z.string() })).length(PROPOSAL_COUNT),
});

/** Trạng thái tra 1 hạt giống — nhớ lại để lượt sau không gọi API lại (đã lưu), hoặc chỉ thử lại tối đa 1 lần/ngày (chưa lưu). */
type CompetitorSeedState = { channelId: string | null; lastAttemptDay: string | null; saved: boolean };
type CompetitorSeedStates = Record<string, CompetitorSeedState>;

/** Phần phụ thuộc gọi I/O thật — tiêm được để test dùng bản giả, không chạm DB/YouTube/AI thật. */
export type ResearchDeps = {
  /** Trạng thái tra từng hạt giống đối thủ đã lưu cho kênh (khoá = `CompetitorSeed.key`) — rỗng = chưa tra lần nào. */
  loadSeedStates: (channel: ChannelId) => Promise<CompetitorSeedStates>;
  /** Lưu lại trạng thái tra hạt giống (có thể chưa tra ra, chỉ để nhớ ngày đã thử — chặn tốn `search` unit mỗi lượt). */
  saveSeedStates: (channel: ChannelId, states: CompetitorSeedStates) => Promise<void>;
  /** Công bố danh sách channelId đối thủ ĐANG theo dõi (chỉ hạt giống đã lưu) — khớp hình dạng interface `app_settings["competitors"]` của spec. */
  publishCompetitorIds: (channel: ChannelId, ids: string[]) => Promise<void>;
  /** Tra `channelId` từ 1 video mẫu (ví dụ link kênh Thanh Pahm) — `null` = không tra được, không chặn lượt chạy. */
  resolveChannelIdFromVideo: (channel: ChannelId, videoId: string) => Promise<string | null>;
  /** Tra `channelId` từ từ khoá (kênh chưa biết id, chỉ biết tên/chủ đề) — `null` = không tra được. */
  resolveChannelIdFromSearch: (channel: ChannelId, query: string) => Promise<string | null>;
  /** Tối đa `limit` video mới nhất của một kênh đối thủ (thống kê view + ngày đăng), mới nhất trước. */
  recentUploads: (channel: ChannelId, channelId: string, limit: number) => Promise<CompetitorVideoRow[]>;
  /** Id video outlier đã đề xuất trong tối đa `PROCESSED_WINDOW_DAYS` ngày gần nhất (khoá = videoId, giá trị = ISO lúc đề xuất) — tránh Grok đề xuất lặp cùng 1 video. */
  loadProcessedOutlierIds: (channel: ChannelId) => Promise<Record<string, string>>;
  saveProcessedOutlierIds: (channel: ChannelId, processed: Record<string, string>) => Promise<void>;
  /** Tóm lý do outlier + đề xuất 3 đề tài/tiêu đề — Grok chat có tìm kiếm, lùi AI dự phòng khi lỗi (xem `proposeTopics`). */
  proposeTopics: (input: ProposeTopicsInput) => Promise<ResearchProposal>;
  recorder: CrewRecorder;
};

/** Số video gần nhất lấy về mỗi kênh đối thủ để tính trung vị — đủ mẫu ổn định, không tốn nhiều unit `videosList`. */
const UPLOADS_WINDOW = 15;
/** Chỉ xét video đăng trong 7 ngày gần nhất làm ứng viên outlier (spec §9: "mỗi ngày lấy video mới"). */
const RECENT_DAYS = 7;
/** 1 video outlier đã đề xuất trong ngần này ngày thì không đề xuất lại (tránh Grok lặp ý mỗi lượt daily). */
const PROCESSED_WINDOW_DAYS = 7;
/** Dọn bớt id outlier đã xử lý quá cũ — tránh `app_settings` phình mãi dù không còn tác dụng chống lặp. */
const PROCESSED_PRUNE_DAYS = 30;
const MS_PER_DAY = 86_400_000;

function isWithinDays(date: Date, now: Date, days: number): boolean {
  return now.getTime() - date.getTime() <= days * MS_PER_DAY;
}

/**
 * Tra/đổi mới trạng thái MỘT hạt giống: đã lưu rồi → dùng ngay, không gọi API. Chưa lưu và CHƯA thử trong NGÀY
 * VN hôm nay → gọi API tra (tối đa 1 lần/ngày cho mọi loại hạt giống — `search` tốn gấp 100 lần `videosList`
 * nên cần chặn; áp cùng mức cho `video` để nhất quán, job daily chạy nhiều lượt/ngày). Đã thử hôm nay rồi mà
 * vẫn chưa lưu → giữ nguyên, không gọi API lại (tránh đốt quota lặp trong cùng ngày).
 */
type ResolveSeedStateInput = { channel: ChannelId; seed: CompetitorSeed; state: CompetitorSeedState; today: string; deps: ResearchDeps };

async function resolveSeedState(o: ResolveSeedStateInput): Promise<CompetitorSeedState> {
  const { channel, seed, state, today, deps } = o;
  if (state.saved && state.channelId) return state;
  if (state.lastAttemptDay === today) return state;
  const resolved =
    seed.kind === "video" ? await deps.resolveChannelIdFromVideo(channel, seed.videoId).catch(() => null) : await deps.resolveChannelIdFromSearch(channel, seed.query).catch(() => null);
  const saved = seed.kind === "video" ? Boolean(resolved) : Boolean(resolved) && seed.autoSave;
  return { channelId: resolved ?? state.channelId, lastAttemptDay: today, saved };
}

function seedPendingNote(seed: CompetitorSeed, state: CompetitorSeedState): string {
  const label = seed.kind === "video" ? seed.videoId : seed.query;
  if (state.channelId) return `đối thủ "${label}": đã tìm ra ứng viên channel ${state.channelId} nhưng cần chủ kênh xác nhận trước khi theo dõi`;
  return `đối thủ "${label}": chưa tra được channelId — cần chủ kênh xác nhận`;
}

/**
 * Trạng thái theo dõi đối thủ của `channel`: hạt giống nào đã lưu (đáng tin, hoặc đã được tự lưu) thì đưa vào
 * `ids` (theo dõi outlier); hạt giống chưa lưu (chưa tra ra, hoặc tra ra nhưng chờ xác nhận) thì đưa lý do vào
 * `pendingNotes` — không bao giờ ném lỗi, không chặn lượt chạy (ruling task-18 round 2).
 */
async function ensureCompetitorIds(channel: ChannelId, now: Date, deps: ResearchDeps): Promise<{ ids: string[]; pendingNotes: string[] }> {
  const today = vnDay(now);
  const states = await deps.loadSeedStates(channel);
  const ids: string[] = [];
  const pendingNotes: string[] = [];
  let changed = false;
  for (const seed of COMPETITOR_SEEDS[channel]) {
    const before = states[seed.key] ?? { channelId: null, lastAttemptDay: null, saved: false };
    const after = await resolveSeedState({ channel, seed, state: before, today, deps });
    if (after !== before) {
      states[seed.key] = after;
      changed = true;
    }
    if (after.saved && after.channelId) ids.push(after.channelId);
    else pendingNotes.push(seedPendingNote(seed, after));
  }
  if (changed) await deps.saveSeedStates(channel, states).catch(() => {});
  await deps.publishCompetitorIds(channel, ids).catch(() => {});
  return { ids, pendingNotes };
}

/** Video outlier của mọi kênh đối thủ trong `competitorIds`, kênh nào chưa lấy được video (0 video) thì bỏ qua, không chặn kênh khác. */
async function flagOutliers(channel: ChannelId, competitorIds: string[], now: Date, deps: ResearchDeps): Promise<FlaggedOutlier[]> {
  const flagged: FlaggedOutlier[] = [];
  for (const channelId of competitorIds) {
    const uploads = await deps.recentUploads(channel, channelId, UPLOADS_WINDOW);
    if (uploads.length === 0) continue;
    const channelMedian = medianViews(uploads.map((video) => video.views));
    const recent = uploads.filter((video) => isWithinDays(video.publishedAt, now, RECENT_DAYS)).map((video) => ({ ...video, channelMedian }));
    for (const video of outliers(recent)) flagged.push({ ...video, channelId });
  }
  return flagged;
}

/** Bỏ video outlier đã đề xuất trong `PROCESSED_WINDOW_DAYS` ngày gần nhất — tránh Grok đề xuất lặp cùng 1 video mỗi lượt daily. */
function dedupeAgainstProcessed(flagged: FlaggedOutlier[], processed: Record<string, string>, now: Date): FlaggedOutlier[] {
  return flagged.filter((video) => {
    const processedAt = processed[video.videoId];
    return !(processedAt && isWithinDays(new Date(processedAt), now, PROCESSED_WINDOW_DAYS));
  });
}

/** Dọn id đã xử lý quá `PROCESSED_PRUNE_DAYS` ngày (không còn chống lặp được nữa) rồi thêm các id vừa đề xuất. */
function markProcessed(processed: Record<string, string>, videoIds: string[], now: Date): Record<string, string> {
  const kept = Object.fromEntries(Object.entries(processed).filter(([, at]) => isWithinDays(new Date(at), now, PROCESSED_PRUNE_DAYS)));
  for (const videoId of videoIds) kept[videoId] = now.toISOString();
  return kept;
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

/**
 * Tóm lý do outlier + đề xuất 3 đề tài/tiêu đề: thử Grok chat có tìm kiếm trước (qua cổng `withGrokAuth` dùng
 * CHUNG với `pipeline/images.ts`, tránh 2 lượt cùng làm mới token) — thiếu `GROK_AUTH_JSON` hoặc lỗi/hết lượt/
 * JSON sai khuôn → lùi sang AI dự phòng của vai `researcher` (chuỗi `crewRoutes`, không tìm kiếm trực tiếp —
 * xem ruling task-18).
 */
export async function proposeTopics(o: ProposeTopicsInput): Promise<ResearchProposal> {
  const summary = o.outliers.map(outlierSummaryLine).join("\n");
  const prompt = `Kênh ${o.channel}. Video đối thủ vượt trội trong ${RECENT_DAYS} ngày qua:\n${summary}`;
  if (process.env.GROK_AUTH_JSON) {
    try {
      const text = await withGrokAuth((authJson) => grokChat({ authJson, system: RESEARCH_SYSTEM_PROMPT, prompt, model: GROK_CHAT_MODEL, onRefresh: saveGrokAuthRefresh }));
      const parsed = proposalSchema.safeParse(parseJsonLoose(text));
      if (parsed.success) return parsed.data;
      console.warn("⚠ Research: Grok chat trả JSON không đúng khuôn — lùi AI dự phòng.");
    } catch (e) {
      console.warn(`⚠ Research: Grok chat lỗi (${e instanceof QuotaExhaustedError ? "hết lượt" : "lỗi khác"}) — lùi AI dự phòng:`, e instanceof Error ? e.message : e);
    }
  }
  const routes = crewRoutes("researcher", await loadCrewOverrides().catch(() => ({})));
  return o.textProvider.generateJson({ system: RESEARCH_SYSTEM_PROMPT, prompt, schema: proposalSchema, routes, role: "researcher", tier: "cheap" });
}

async function readAppSetting<T>(key: string): Promise<T | undefined> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).catch(() => []);
  return row?.value as T | undefined;
}

async function writeAppSetting(key: string, value: unknown): Promise<void> {
  await db().insert(appSettings).values({ key, value }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

const COMPETITOR_SEED_STATES_KEY = "research_competitor_seeds";
type SeedStatesSetting = Partial<Record<ChannelId, CompetitorSeedStates>>;

async function defaultLoadSeedStates(channel: ChannelId): Promise<CompetitorSeedStates> {
  const value = await readAppSetting<SeedStatesSetting>(COMPETITOR_SEED_STATES_KEY);
  return value?.[channel] ?? {};
}

async function defaultSaveSeedStates(channel: ChannelId, states: CompetitorSeedStates): Promise<void> {
  const current = (await readAppSetting<SeedStatesSetting>(COMPETITOR_SEED_STATES_KEY)) ?? {};
  await writeAppSetting(COMPETITOR_SEED_STATES_KEY, { ...current, [channel]: states });
}

/** Danh sách công bố `app_settings["competitors"]` (interface spec §9: `{ "lich-su": string[], "chuyen-doi": string[] }`) — chỉ để đọc/hiển thị, nguồn thật vẫn là `research_competitor_seeds`. */
const COMPETITORS_KEY = "competitors";
type CompetitorsSetting = Partial<Record<ChannelId, string[]>>;

async function defaultPublishCompetitorIds(channel: ChannelId, ids: string[]): Promise<void> {
  const current = (await readAppSetting<CompetitorsSetting>(COMPETITORS_KEY)) ?? {};
  await writeAppSetting(COMPETITORS_KEY, { ...current, [channel]: ids });
}

const PROCESSED_OUTLIERS_KEY = (channel: ChannelId): string => `research_processed:${channel}`;

async function defaultLoadProcessedOutlierIds(channel: ChannelId): Promise<Record<string, string>> {
  return (await readAppSetting<Record<string, string>>(PROCESSED_OUTLIERS_KEY(channel))) ?? {};
}

async function defaultSaveProcessedOutlierIds(channel: ChannelId, processed: Record<string, string>): Promise<void> {
  await writeAppSetting(PROCESSED_OUTLIERS_KEY(channel), processed);
}

const YOUTUBE_DATA_API = "https://www.googleapis.com/youtube/v3";
/** Hạn chờ một lệnh gọi YouTube Data API v3 — tránh job daily treo cả lượt vì 1 lệnh gọi mạng không phản hồi. */
const YOUTUBE_API_TIMEOUT_MS = 30_000;

/**
 * Gọi YouTube Data API v3 bằng access token OAuth của CHÍNH kênh `channel` (`channelToken`, scope
 * `youtube.force-ssl` đã có từ lúc kết nối YouTube) — đọc dữ liệu CÔNG KHAI của kênh đối thủ không cần token
 * của họ, không cần thêm khoá API nào. Chưa kết nối YouTube cho `channel` → `null` (không chặn lượt chạy).
 * Luôn ghi unit đã dùng (`recordYoutubeUnits`) để Studio thấy đúng hạn mức còn lại.
 */
async function callYoutubeDataApi<T>(channel: ChannelId, path: string, params: Record<string, string>, op: YtOp): Promise<T | null> {
  const bearer = await channelToken(channel).catch(() => null);
  if (!bearer) return null;
  const url = new URL(`${YOUTUBE_DATA_API}/${path}`);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(YOUTUBE_API_TIMEOUT_MS) }).catch(() => null);
  await recordYoutubeUnits(op).catch(() => {});
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as T | null;
}

type VideosListBody = { items?: { id?: string; snippet?: { channelId?: string; title?: string; publishedAt?: string }; statistics?: { viewCount?: string } }[] };

async function defaultResolveChannelIdFromVideo(channel: ChannelId, videoId: string): Promise<string | null> {
  const body = await callYoutubeDataApi<VideosListBody>(channel, "videos", { part: "snippet", id: videoId }, "videosList");
  return body?.items?.[0]?.snippet?.channelId ?? null;
}

type SearchListBody = { items?: { id?: { channelId?: string } }[] };

async function defaultResolveChannelIdFromSearch(channel: ChannelId, query: string): Promise<string | null> {
  const body = await callYoutubeDataApi<SearchListBody>(channel, "search", { part: "snippet", type: "channel", maxResults: "1", q: query }, "search");
  return body?.items?.[0]?.id?.channelId ?? null;
}

type ChannelsListBody = { items?: { contentDetails?: { relatedPlaylists?: { uploads?: string } } }[] };
type PlaylistItemsListBody = { items?: { contentDetails?: { videoId?: string } }[] };

/** Video mới nhất của một kênh đối thủ: `channels.list` lấy playlist "uploads" → `playlistItems.list` lấy id video → `videos.list` lấy tiêu đề/view/ngày đăng. */
async function defaultRecentUploads(channel: ChannelId, competitorChannelId: string, limit: number): Promise<CompetitorVideoRow[]> {
  const channelBody = await callYoutubeDataApi<ChannelsListBody>(channel, "channels", { part: "contentDetails", id: competitorChannelId }, "channelsList");
  const uploadsPlaylist = channelBody?.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylist) return [];
  const itemsBody = await callYoutubeDataApi<PlaylistItemsListBody>(channel, "playlistItems", { part: "contentDetails", playlistId: uploadsPlaylist, maxResults: String(limit) }, "playlistItemsList");
  const videoIds = (itemsBody?.items ?? []).map((item) => item.contentDetails?.videoId).filter((id): id is string => Boolean(id));
  if (videoIds.length === 0) return [];
  const videosBody = await callYoutubeDataApi<VideosListBody>(channel, "videos", { part: "snippet,statistics", id: videoIds.join(",") }, "videosList");
  return (videosBody?.items ?? [])
    .filter((item): item is { id: string; snippet: { title: string; publishedAt: string }; statistics?: { viewCount?: string } } => Boolean(item.id && item.snippet?.title && item.snippet?.publishedAt))
    .map((item) => ({ videoId: item.id, title: item.snippet.title, views: Number(item.statistics?.viewCount ?? 0), publishedAt: new Date(item.snippet.publishedAt) }));
}

function defaultResearchDeps(recorder: CrewRecorder): ResearchDeps {
  return {
    loadSeedStates: defaultLoadSeedStates,
    saveSeedStates: defaultSaveSeedStates,
    publishCompetitorIds: defaultPublishCompetitorIds,
    resolveChannelIdFromVideo: defaultResolveChannelIdFromVideo,
    resolveChannelIdFromSearch: defaultResolveChannelIdFromSearch,
    recentUploads: defaultRecentUploads,
    loadProcessedOutlierIds: defaultLoadProcessedOutlierIds,
    saveProcessedOutlierIds: defaultSaveProcessedOutlierIds,
    proposeTopics,
    recorder,
  };
}

export type RunResearchInput = { channel: ChannelId; textProvider: TextProvider; recorder?: CrewRecorder; deps?: Partial<Omit<ResearchDeps, "recorder">> };

/** Lời mở đầu `summary` khi còn hạt giống đối thủ chờ chủ kênh xác nhận — gắn vào cả nhánh skip/done để Studio (Phòng Nghiên cứu) thấy ngay. */
function withPendingNotesPrefix(summary: string, pendingNotes: string[]): string {
  return pendingNotes.length > 0 ? `${pendingNotes.join("; ")}. ${summary}` : summary;
}

/**
 * Theo dõi đối thủ (vai `researcher`, spec §9): video mới 7 ngày của các kênh đối thủ của `channel` vượt trung
 * vị kênh ≥3 lần → "outlier" → bỏ outlier đã đề xuất trong 7 ngày qua (chống lặp) → Grok chat (có tìm kiếm) tóm
 * lý do + đề xuất 3 đề tài/tiêu đề, lùi AI dự phòng khi Grok lỗi. Ghi 1 lượt `crew_jobs(researcher)`; chưa có
 * kênh đối thủ nào theo dõi được hoặc không có outlier mới thì `skip`/`done` tương ứng — không bao giờ ném ra
 * ngoài (job daily gọi và chỉ cảnh báo khi lỗi, xem `pipeline/daily.ts`).
 */
export async function runResearch(o: RunResearchInput): Promise<void> {
  const recorder = o.recorder ?? new CrewRecorder();
  const deps: ResearchDeps = { ...defaultResearchDeps(recorder), ...o.deps, recorder };
  const job = await deps.recorder.start("researcher", {});
  try {
    const now = new Date();
    const { ids: competitorIds, pendingNotes } = await ensureCompetitorIds(o.channel, now, deps);
    if (competitorIds.length === 0) {
      await job.skip(withPendingNotesPrefix(`Chưa có kênh đối thủ nào đang theo dõi cho kênh ${o.channel}`, pendingNotes));
      return;
    }
    const flagged = await flagOutliers(o.channel, competitorIds, now, deps);
    const processed = await deps.loadProcessedOutlierIds(o.channel).catch(() => ({}));
    const freshFlagged = dedupeAgainstProcessed(flagged, processed, now);
    if (freshFlagged.length === 0) {
      const summary =
        flagged.length === 0
          ? `Không có video outlier trong ${RECENT_DAYS} ngày (${competitorIds.length} kênh đối thủ)`
          : `${flagged.length} video outlier nhưng đã đề xuất trong ${PROCESSED_WINDOW_DAYS} ngày qua — không đề xuất lặp`;
      await job.done({ summary: withPendingNotesPrefix(summary, pendingNotes), output: { outliers: [] } });
      return;
    }
    const proposal = await deps.proposeTopics({ channel: o.channel, outliers: freshFlagged, textProvider: o.textProvider });
    await deps.saveProcessedOutlierIds(o.channel, markProcessed(processed, freshFlagged.map((video) => video.videoId), now)).catch(() => {});
    await job.done({ summary: withPendingNotesPrefix(proposal.insight, pendingNotes), output: { outliers: freshFlagged, proposal } });
  } catch (e) {
    await job.fail(e);
  }
}
