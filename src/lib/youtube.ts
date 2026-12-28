import { eq, like, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters, series, videos, type VideoMeta } from "@/db/schema";
import { CHANNEL_URL } from "./channel";
import { decrypt, encrypt } from "./crypto";
import { DETECTIVE_CHANNEL_KEY } from "./detective/detective-story";
import { footballTags } from "./football/youtube-meta";
import { recordYoutubeUnits } from "./yt-units";
import { cleanTags } from "./youtube-tags";
import { PUBLIC_TITLE_LIMIT as YOUTUBE_TITLE_LIMIT } from "./story/constants/life-publication.constant";
import { aiDisclosedStatus } from "./youtube-status";

export const YT_KEY = "youtube";
/** Kênh gốc (Thôn Phệ Audio) — token ở app_settings "youtube"; kênh khác ở "youtube:<khoá>". Mỗi bộ truyện gắn 1 kênh (series.channel). */
export const MAIN_CHANNEL = "main";
export const ytKey = (ch: string) => (ch === MAIN_CHANNEL ? YT_KEY : `${YT_KEY}:${ch}`);
/** Khoá kênh hợp lệ: chữ thường, số, gạch ngang (dùng trong URL và tên key). */
export const isChannelKey = (ch: string) => /^[a-z0-9-]{1,24}$/.test(ch);
/** Kết nối OAuth của một kênh YouTube. */
export interface YoutubeAuth {
  /** Token làm mới, mã hóa khi lưu DB. */
  refreshToken: string;
  /** Tên hiển thị YouTube khi kết nối. */
  channel: string | null;
  /** ID ổn định của kênh. */
  channelId?: string | null;
  /** Handle do YouTube cung cấp trong snippet.customUrl. */
  handle?: string | null;
  /** Thời điểm hoàn thành kết nối OAuth. */
  connectedAt: string;
}

/** Token bị thu hồi/hết hạn — người dùng phải bấm "Kết nối YouTube" lại. */
export class YoutubeAuthError extends Error {}

// youtube.upload để đăng; youtube.force-ssl để đặt thumbnail và đọc tên kênh; yt-analytics.readonly để đọc giữ chân/CTR (Task 13).
// Token nối trước khi thêm scope này vẫn thiếu quyền đọc Analytics — không ép đăng nhập lại ở luồng đăng, chỉ Studio mới hiện nút "Kết nối lại YouTube".
const SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];

function client() {
  const id = process.env.YOUTUBE_CLIENT_ID;
  const secret = process.env.YOUTUBE_CLIENT_SECRET;
  if (!id || !secret) throw new Error("Thiếu YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET — xem README phần Tự đăng YouTube.");
  return { id, secret };
}

export function authUrl(state: string, redirectUri: string) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: client().id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    // Luôn hỏi lại để Google trả refresh token mới.
    prompt: "consent",
    state,
  }).toString();
  return url.toString();
}

async function token(params: Record<string, string>) {
  const { id, secret } = client();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...params }),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; error?: string; error_description?: string };
  if (body.error === "invalid_grant") throw new YoutubeAuthError("Token YouTube đã hết hạn hoặc bị thu hồi — bấm “Kết nối YouTube” lại.");
  if (!res.ok || !body.access_token) throw new Error(`Google OAuth lỗi: ${body.error_description ?? body.error ?? res.status}`);
  return body;
}

/** Đổi mã cấp quyền và đọc danh tính công khai của kênh vừa kết nối. */
export async function exchangeCode(code: string, redirectUri: string): Promise<YoutubeAuth> {
  const t = await token({ code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  if (!t.refresh_token) throw new Error("Google không trả refresh token — gỡ quyền app ở myaccount.google.com/permissions rồi kết nối lại.");
  const res = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
    headers: { Authorization: `Bearer ${t.access_token}` },
  });
  if (!res.ok) {
    throw new YoutubeAuthError(`Không đọc được thông tin kênh YouTube (HTTP ${res.status}).`);
  }

  const body = (await res.json()) as { items?: { id?: string; snippet?: { title?: string; customUrl?: string } }[] };
  const it = body.items?.[0];
  const auth = { refreshToken: t.refresh_token, channel: it?.snippet?.title ?? null, channelId: it?.id ?? null, handle: it?.snippet?.customUrl ?? null, connectedAt: new Date().toISOString() };

  return auth;
}

export async function accessToken(refreshToken: string) {
  return (await token({ refresh_token: refreshToken, grant_type: "refresh_token" })).access_token!;
}

/** Bản ghi app_settings[YT_KEY] → thông tin kênh. Token lưu mã hoá; token cũ (trước khi có mã hoá) vẫn đọc được. */
export function parseYoutubeAuth(raw: unknown): YoutubeAuth | null {
  const v = raw as Partial<YoutubeAuth> | undefined;
  if (!v?.refreshToken) return null;

  const auth = { refreshToken: decrypt(v.refreshToken), channel: v.channel ?? null, channelId: v.channelId ?? null, ...(v.handle ? { handle: v.handle } : {}), connectedAt: v.connectedAt ?? "" };

  return auth;
}

export async function getYoutubeAuth(ch: string = MAIN_CHANNEL): Promise<YoutubeAuth | null> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, ytKey(ch)));
  return parseYoutubeAuth(row?.value);
}

export async function saveYoutubeAuth(auth: YoutubeAuth | null, ch: string = MAIN_CHANNEL) {
  if (!auth) return void (await db().delete(appSettings).where(eq(appSettings.key, ytKey(ch))));
  const value = { ...auth, refreshToken: encrypt(auth.refreshToken) };
  await db()
    .insert(appSettings)
    .values({ key: ytKey(ch), value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/** Mọi kênh đã kết nối (kênh gốc trước). */
export async function listYoutubeChannels(): Promise<{ key: string; auth: YoutubeAuth }[]> {
  const rows = await db().select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(or(eq(appSettings.key, YT_KEY), like(appSettings.key, `${YT_KEY}:%`)));
  return rows
    .filter((r) => r.key === YT_KEY || r.key.startsWith(`${YT_KEY}:`))
    .map((r) => ({ key: r.key === YT_KEY ? MAIN_CHANNEL : r.key.slice(YT_KEY.length + 1), auth: parseYoutubeAuth(r.value) }))
    .filter((r): r is { key: string; auth: YoutubeAuth } => r.auth != null)
    .sort((a, b) => Number(b.key === MAIN_CHANNEL) - Number(a.key === MAIN_CHANNEL) || a.key.localeCompare(b.key));
}

/** Kênh của bộ truyện / của video (qua chương → bộ). Không tìm thấy → kênh gốc. */
export async function channelOfSeries(seriesId: number): Promise<string> {
  const [r] = await db().select({ ch: series.channel }).from(series).where(eq(series.id, seriesId));
  return r?.ch ?? MAIN_CHANNEL;
}
export async function channelOfVideo(videoId: number): Promise<string> {
  const [r] = await db()
    .select({ ch: series.channel })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(eq(videos.id, videoId));
  return r?.ch ?? MAIN_CHANNEL;
}
/** Kênh có video YouTube này (id video dài hoặc Short). Không thấy → kênh gốc. */
export async function channelOfYoutubeId(youtubeId: string): Promise<string> {
  const { or } = await import("drizzle-orm");
  const [r] = await db()
    .select({ ch: series.channel })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(or(eq(videos.youtubeVideoId, youtubeId), eq(videos.youtubeShortId, youtubeId),
      sql`${videos.meta}->'companionShort'->'clips' @> ${JSON.stringify([{ youtubeId }])}::jsonb`));
  return r?.ch ?? MAIN_CHANNEL;
}

/** Link kênh (theo ID, không gãy khi đổi handle) cho mô tả / bình luận. Kênh phụ chưa kết nối → link kênh gốc. */
export async function channelUrlOf(ch: string): Promise<string> {
  if (ch === MAIN_CHANNEL) return CHANNEL_URL;
  const auth = await getYoutubeAuth(ch).catch(() => null);
  return auth?.channelId ? `https://www.youtube.com/channel/${auth.channelId}` : CHANNEL_URL;
}

/** Đọc riêng tên, handle và ID công khai của chính kết nối kênh, kể cả kết nối cũ chỉ có ID. */
export async function loadLifeMetadataChannel(channelKey: string) {
  const [row] = await db().select({
    name: sql<string | null>`${appSettings.value}->>'channel'`,
    handle: sql<string | null>`${appSettings.value}->>'handle'`,
    id: sql<string | null>`${appSettings.value}->>'channelId'`,
  }).from(appSettings).where(eq(appSettings.key, ytKey(channelKey)));
  const channelHandle = row?.handle?.trim();
  const validHandle = channelHandle && /^@[\p{L}\p{N}._-]+$/u.test(channelHandle);
  const validId = row?.id && /^UC[\w-]{22}$/u.test(row.id);
  const name = row?.name?.trim();
  const missingIdentity = !name || (!validHandle && !validId);
  if (missingIdentity) {
    throw new Error(`Thiếu tên, handle hoặc ID YouTube hợp lệ cho kênh ${channelKey}.`);
  }

  const channelPath = validHandle ? channelHandle : `channel/${row.id}`;
  const url = `https://www.youtube.com/${channelPath}`;

  return { name, url };
}

/** Access token của kênh (ném YoutubeAuthError nếu chưa kết nối). */
export async function channelToken(ch: string): Promise<string> {
  const auth = await getYoutubeAuth(ch);
  if (!auth) throw new YoutubeAuthError(`Chưa kết nối YouTube cho kênh "${ch}".`);
  return accessToken(auth.refreshToken);
}

/** Khoá app_settings giữ cờ "kênh này cần kết nối lại YouTube" (token cũ thiếu scope mới, vd yt-analytics.readonly). */
const reconnectKey = (ch: string) => `youtube_needs_reconnect:${ch}`;
/**
 * Giá trị `reason`/`status` Google trả khi access token thiếu scope cần — không dùng regex trên message vì message
 * đổi câu chữ giữa các phiên bản API, dễ khớp nhầm lỗi quyền kiểu khác.
 */
const INSUFFICIENT_SCOPE_CODES = new Set(["insufficientPermissions", "ACCESS_TOKEN_SCOPE_INSUFFICIENT"]);

/** Google trả 403 vì token thiếu scope (chưa qua đúng dòng người dùng bấm "Kết nối lại YouTube", chưa phải lỗi khác). */
export function isInsufficientScopeError(body: unknown): boolean {
  const e = (body as { error?: { errors?: { reason?: string }[]; status?: string } } | null)?.error;
  const reason = e?.errors?.[0]?.reason;
  const status = e?.status;
  return (reason != null && INSUFFICIENT_SCOPE_CODES.has(reason)) || (status != null && INSUFFICIENT_SCOPE_CODES.has(status));
}

/**
 * Đánh dấu kênh cần kết nối lại (gọi khi API trả 403 insufficientPermissions) — Studio hiện nút "Kết nối lại YouTube".
 * Không giữ cache trong tiến trình: mỗi instance serverless có thể là tiến trình khác nhau giữa 2 lượt gọi, cache
 * trong bộ nhớ sẽ phục vụ cờ cũ — đọc/ghi thẳng DB (chi phí 1 truy vấn, tần suất thấp).
 */
export async function markNeedsReconnect(ch: string) {
  await db()
    .insert(appSettings)
    .values({ key: reconnectKey(ch), value: { flag: true } })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: { flag: true }, updatedAt: new Date() } })
    .catch(() => {});
}

/** Xoá cờ sau một lượt gọi Analytics/API thành công hoặc khi chủ kênh kết nối lại. Chỉ ghi DELETE khi cờ đang set. */
export async function clearNeedsReconnect(ch: string) {
  const isSet = await needsReconnect(ch);
  if (!isSet) return;
  await db()
    .delete(appSettings)
    .where(eq(appSettings.key, reconnectKey(ch)))
    .catch(() => {});
}

/** Kênh có đang cần kết nối lại YouTube không. Lỗi đọc DB → coi như không cần (không chặn UI vì lỗi phụ). */
export async function needsReconnect(ch: string): Promise<boolean> {
  return db()
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, reconnectKey(ch)))
    .then(([row]) => Boolean((row?.value as { flag?: boolean } | undefined)?.flag))
    .catch(() => false);
}

/** Khoá app_settings giữ id job YouTube Reporting API (vd report reach) đã tạo cho kênh — mỗi kênh tạo job 1 lần. */
const reportingJobKey = (ch: string) => `yt_reporting_job:${ch}`;

/** Id job Reporting API đã lưu cho kênh + loại report (null = chưa tạo bao giờ, hoặc lỗi đọc DB). */
export async function getReportingJobId(ch: string, reportTypeId: string): Promise<string | null> {
  return db()
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, reportingJobKey(ch)))
    .then(([row]) => {
      const saved = row?.value as { reportTypeId?: string; jobId?: string } | undefined;
      return saved?.reportTypeId === reportTypeId ? (saved.jobId ?? null) : null;
    })
    .catch(() => null);
}

/** Lưu id job Reporting API vừa tạo/tìm được cho kênh — lượt gọi sau không tạo job lặp. */
export async function saveReportingJobId(ch: string, reportTypeId: string, jobId: string): Promise<void> {
  const value = { reportTypeId, jobId };
  await db()
    .insert(appSettings)
    .values({ key: reportingJobKey(ch), value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } })
    .catch(() => {});
}

/** Origin đã đăng ký làm redirect URI trên Google OAuth — ghim cố định để tên miền phụ (bi-studio.vercel.app) không gây redirect_uri_mismatch. */
export const OAUTH_ORIGIN = new URL(process.env.OAUTH_ORIGIN || "https://ma-ton-studio.vercel.app").origin;

const isLocalHost = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";

/**
 * Nếu request đến từ origin khác `OAUTH_ORIGIN` (và không phải localhost) → URL tuyệt đối để 302 sang origin đã ghim, giữ path + query; ngược lại null.
 * Đích luôn dựng từ `oauthOrigin` (cấu hình), không lấy từ query/header → không thành open redirect.
 */
export function oauthRedirectTarget(requestUrl: URL, oauthOrigin: string = OAUTH_ORIGIN): string | null {
  if (isLocalHost(requestUrl.hostname) || requestUrl.origin === oauthOrigin) return null;
  return `${oauthOrigin}${requestUrl.pathname}${requestUrl.search}`;
}

/** Redirect URI gửi Google: localhost giữ nguyên origin (dev), còn lại dùng origin đã ghim. */
export const redirectUri = (origin: string, oauthOrigin: string = OAUTH_ORIGIN) =>
  `${isLocalHost(new URL(origin).hostname) ? origin : oauthOrigin}/api/youtube/callback`;

/** YouTube từ chối tag tổng > 500 ký tự (tag có dấu cách tính thêm 2 dấu ngoặc) và ký tự < > trong tiêu đề/mô tả. */
export { cleanTags } from "./youtube-tags";
export const noAngle = (s: string) => s.replace(/[<>]/g, "");

/** Giới hạn ký tự mô tả của API YouTube. */
const YOUTUBE_DESCRIPTION_LIMIT = 5000;
/** ID danh mục giải trí của YouTube. */
const ENTERTAINMENT_CATEGORY = "24";
/** Mã ngôn ngữ Việt Nam mà kênh dùng cho metadata. */
const VIETNAMESE = "vi";

/** Sửa tiêu đề / mô tả / tag của video đã có trên YouTube (videos.update ghi đè cả snippet nên gửi đủ trường). */
export async function updateYoutubeSnippet(youtubeId: string, s: Pick<VideoMeta, "title" | "description" | "tags" | "lifeMetadataVersion">, life = false) {
  const channel = await channelOfYoutubeId(youtubeId);
  const auth = await getYoutubeAuth(channel);
  if (!auth) throw new YoutubeAuthError("Chưa kết nối YouTube.");

  const publicationChannel = s.lifeMetadataVersion ? auth.channel : undefined;
  const keepsOwnTags = channel === DETECTIVE_CHANNEL_KEY;
  const tags = keepsOwnTags ? footballTags(s.tags) : cleanTags(s.tags, life, publicationChannel);
  const token = await accessToken(auth.refreshToken);
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const snippet = { title: noAngle(s.title).slice(0, YOUTUBE_TITLE_LIMIT), description: noAngle(s.description).slice(0, YOUTUBE_DESCRIPTION_LIMIT), tags, categoryId: ENTERTAINMENT_CATEGORY, defaultLanguage: VIETNAMESE };
  const body = JSON.stringify({ id: youtubeId, snippet });
  const snippetResponse = await fetch("https://www.googleapis.com/youtube/v3/videos?part=snippet", { method: "PUT", headers, body });
  await recordYoutubeUnits("videoUpdate");
  if (!snippetResponse.ok) throw new Error(`YouTube từ chối cập nhật: ${snippetResponse.status} ${(await snippetResponse.text()).slice(0, 200)}`);
}

/** Gỡ lịch công chiếu, giữ video ở RIÊNG TƯ (không xoá) — dùng khi tập chưa đạt chuẩn, chờ bản dựng lại. */
export async function holdYoutubeVideo(youtubeId: string) {
  const auth = await getYoutubeAuth(await channelOfYoutubeId(youtubeId));
  if (!auth) throw new YoutubeAuthError("Chưa kết nối YouTube.");
  const res = await fetch("https://www.googleapis.com/youtube/v3/videos?part=status", {
    method: "PUT",
    headers: { Authorization: `Bearer ${await accessToken(auth.refreshToken)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id: youtubeId, status: aiDisclosedStatus({ privacyStatus: "private", embeddable: true, publicStatsViewable: true }) }),
  });
  if (!res.ok) throw new Error(`YouTube từ chối giữ riêng tư: ${res.status} ${(await res.text()).slice(0, 200)}`);
}

/** Đổi giờ công chiếu của video đang ở chế độ lên lịch (private + publishAt). Video đã công khai thì YouTube từ chối — bỏ qua. */
export async function updateYoutubePublishAt(youtubeId: string, publishAt: Date) {
  const auth = await getYoutubeAuth(await channelOfYoutubeId(youtubeId));
  if (!auth) throw new YoutubeAuthError("Chưa kết nối YouTube.");
  const res = await fetch("https://www.googleapis.com/youtube/v3/videos?part=status", {
    method: "PUT",
    headers: { Authorization: `Bearer ${await accessToken(auth.refreshToken)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id: youtubeId, status: aiDisclosedStatus({ privacyStatus: "private", publishAt: publishAt.toISOString(), embeddable: true, publicStatsViewable: true }) }),
  });
  if (!res.ok) throw new Error(`YouTube từ chối đổi lịch: ${res.status} ${(await res.text()).slice(0, 200)}`);
}
