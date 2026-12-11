// Thư viện nhạc AI (ACE-Step) theo kênh: bài sinh ra chờ chủ kênh nghe duyệt trong Studio, bài đã duyệt render dùng lại mãi.
// Lưu trong `app_settings["music_library:<kênh>"]` (mảng bài). Studio và `daily` cùng ghi nên mọi lần ghi là MỘT câu SQL
// nguyên tử trên jsonb — không đọc cả mảng rồi ghi đè, để hai bên không làm mất bài của nhau.
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { HISTORY_MUSIC_MOODS } from "@/lib/crew/history-defaults";

export type MusicEngine = "kaggle" | "cpu" | "library";
export type MusicGeneration = { engines: MusicEngine[]; libraryFallback: boolean; createdAt: string };

export type MusicTrackStatus = "pending" | "approved" | "rejected";

export type MusicTrack = {
  engine?: MusicEngine;
  id: string;
  channel: string;
  mood: string;
  prompt: string;
  /** Tên tệp trong Release `music-library`; cũng là tên tệp cache khi render. */
  asset: string;
  url: string;
  durationSec: number;
  lufs: number;
  status: MusicTrackStatus;
  createdAt: string;
  decidedAt?: string;
};

export type MusicDecision = { channel: string; id: string; status: Exclude<MusicTrackStatus, "pending"> };

export type MoodShortage = { mood: string; count: number };

export type ChannelTracks = { channel: string; tracks: readonly MusicTrack[] };

/** Trần thư viện theo từng mood: bài duyệt, bài chờ duyệt, tổng mọi trạng thái (chặn đốt GPU khi bị bỏ liên tục), bài sinh mỗi lượt. */
export const MUSIC_TRACK_CAPS = { approved: 3, pending: 3, total: 12, perRun: 3 } as const;

/** Mood của mỗi kênh — khớp bảng chọn nhạc của pipeline (`LIFE_TRACKS`, `HISTORY_MUSIC_MOODS`). */
export const MUSIC_MOODS: Record<string, readonly string[]> = {
  "chuyen-doi": ["calm", "tension", "elegy", "hope"],
  "lich-su": Object.keys(HISTORY_MUSIC_MOODS),
};

const NO_VOCALS = "instrumental background score, no vocals, no lyrics, seamless loop, no sudden changes";

/** Prompt ACE-Step cho từng mood của từng kênh — nhạc nền không lời, dưới giọng đọc. */
export const MUSIC_PROMPTS: Record<string, Record<string, string>> = {
  "chuyen-doi": {
    calm: `gentle solo piano with soft strings, warm and reflective, slow tempo, ${NO_VOCALS}`,
    tension: `low sustained strings and subtle pulsing cello, uneasy and suspenseful, slow build, ${NO_VOCALS}`,
    elegy: `mournful solo cello and piano, sorrowful and tender, very slow, ${NO_VOCALS}`,
    hope: `soft piano arpeggios with warm strings rising gently, hopeful and consoling, ${NO_VOCALS}`,
  },
  "lich-su": {
    calm: `serene East Asian ambience with bamboo flute and guzheng, contemplative, slow, ${NO_VOCALS}`,
    march: `steady war drums with low brass and strings, marching army, solemn and determined, ${NO_VOCALS}`,
    battle: `intense cinematic percussion with taiko drums and driving strings, epic battle, ${NO_VOCALS}`,
    elegy: `sorrowful erhu and soft strings, lament for the fallen, very slow, ${NO_VOCALS}`,
  },
};

/** Asset nhạc nằm trên Release GitHub; trang Studio chỉ phát URL có tiền tố này (dữ liệu DB không được tự nhúng nguồn lạ vào `<audio>`). */
const PLAYABLE_URL_PREFIX = "https://github.com/";

/** URL bài nhạc có an toàn để đưa vào trình nghe không; giá trị không phải chuỗi (bản ghi hỏng) là không. */
export function isPlayableMusicUrl(url: unknown): boolean {
  return typeof url === "string" && url.startsWith(PLAYABLE_URL_PREFIX);
}

/** Khoá `app_settings` của thư viện nhạc một kênh: `music_library:<kênh>`. */
export function musicLibraryKey(channel: string): string {
  return `music_library:${channel}`;
}

function countByStatus(tracks: readonly MusicTrack[], status: MusicTrackStatus): number {
  return tracks.filter((track) => track.status === status).length;
}

/** Số bài cần sinh thêm cho một mood: không quá trần chờ duyệt, trần mỗi lượt, trần tổng; đã đủ bài duyệt thì 0. */
function shortageOfMood(moodTracks: readonly MusicTrack[]): number {
  if (countByStatus(moodTracks, "approved") >= MUSIC_TRACK_CAPS.approved) return 0;
  const room = Math.min(
    MUSIC_TRACK_CAPS.pending - countByStatus(moodTracks, "pending"),
    MUSIC_TRACK_CAPS.perRun,
    MUSIC_TRACK_CAPS.total - moodTracks.length,
  );
  return Math.max(0, room);
}

/** Các mood của kênh còn thiếu bài (chỉ liệt kê count > 0); kênh lạ hay bài thuộc mood ngoài bảng thì bỏ qua. */
export function moodsNeedingTracks({ channel, tracks }: ChannelTracks): MoodShortage[] {
  const moods = MUSIC_MOODS[channel] ?? [];
  return moods
    .map((mood) => ({ mood, count: shortageOfMood(tracks.filter((track) => track.mood === mood)) }))
    .filter(({ count }) => count > 0);
}

/** Mảng bài hiện có của dòng `app_settings`; giá trị không phải mảng (ghi tay) coi như rỗng. */
const currentLibrary = sql`case when jsonb_typeof(${appSettings.value}) = 'array' then ${appSettings.value} else '[]'::jsonb end`;

/** Bài của kênh (rỗng khi chưa có bản ghi). */
export async function readMusicLibrary(channel: string): Promise<MusicTrack[]> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, musicLibraryKey(channel)));
  return Array.isArray(row?.value) ? (row.value as MusicTrack[]) : [];
}

/**
 * Thêm bài mới (trạng thái `pending`) vào thư viện kênh trong MỘT câu upsert: bài cũ giữ nguyên thứ tự, bài mới nối
 * sau và bị bỏ nếu `id` đã có — chạy lại cùng lượt không nhân đôi bài, và không đè quyết định Studio vừa ghi.
 */
export async function addPendingTracks(channel: string, tracks: readonly MusicTrack[]): Promise<void> {
  if (tracks.length === 0) return;
  const merged = sql`(select coalesce(jsonb_agg(combined.element order by combined.source, combined.position), '[]'::jsonb) from (
      select kept.element, 0 as source, kept.position from jsonb_array_elements(${currentLibrary}) with ordinality as kept(element, position)
      union all
      select incoming.element, 1 as source, incoming.position from jsonb_array_elements(excluded.value) with ordinality as incoming(element, position)
      where not exists (select 1 from jsonb_array_elements(${currentLibrary}) as known(element) where known.element->>'id' = incoming.element->>'id')
    ) as combined)`;
  await db().insert(appSettings)
    .values({ key: musicLibraryKey(channel), value: [...tracks] })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: merged, updatedAt: new Date() } });
}

/**
 * Ghi quyết định duyệt/bỏ qua của chủ kênh cho đúng bài `id` trong MỘT câu UPDATE (vá phần tử theo id, các bài khác
 * nguyên vẹn). `false` khi thư viện của kênh không có bài đó — không ghi gì.
 */
export async function decideMusicTrack({ channel, id, status }: MusicDecision): Promise<boolean> {
  const patch = JSON.stringify({ status, decidedAt: new Date().toISOString() });
  const decided = sql`(select coalesce(jsonb_agg(case when item.element->>'id' = ${id} then item.element || ${patch}::jsonb else item.element end order by item.position), '[]'::jsonb)
    from jsonb_array_elements(${currentLibrary}) with ordinality as item(element, position))`;
  const hasTrack = sql`${currentLibrary} @> ${JSON.stringify([{ id }])}::jsonb`;
  const updated = await db().update(appSettings)
    .set({ value: decided, updatedAt: new Date() })
    .where(and(eq(appSettings.key, musicLibraryKey(channel)), hasTrack))
    .returning({ key: appSettings.key });
  return updated.length > 0;
}

/** Producer outcome is separate from track provenance: library fallback creates no new track. */
export async function recordMusicGeneration(result: MusicGeneration): Promise<void> {
  await db().insert(appSettings).values({ key: "music_generation", value: result })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: result, updatedAt: new Date() } });
}

/** Last producer outcome; null before the first enabled generation run. */
export async function readMusicGeneration(): Promise<MusicGeneration | null> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, "music_generation"));
  return row?.value as MusicGeneration ?? null;
}
