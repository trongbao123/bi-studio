// Bài nhạc AI đã duyệt cho render: tải từ Release về `.cache/music/<asset>` (cache theo tên asset) rồi trả bảng
// mood → file để `lifeMusicPlan` / `pickHistoryTrack` ưu tiên. Render không bao giờ chết vì nhạc AI: bài tải lỗi
// bị bỏ, mood hết bài thì lùi kho Kevin MacLeod, đọc thư viện lỗi thì trả bảng rỗng.
import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { readMusicLibrary, type MusicTrack } from "@/lib/music-library";
import { downloadTo } from "./kaggle";

/** Bài AI luôn nằm ở thư mục này — `isAiMusicFile` dựa vào đó để bỏ qua ghi công CC BY. */
const musicCacheDir = (): string => path.resolve(".cache", "music");

/** Bảng mood → danh sách file bài AI đã duyệt và tải được. */
export type AiTracksByMood = Record<string, string[]>;

/** Bài có phải nhạc AI (nằm đúng trong `.cache/music`) — nhạc kho CC BY thì không. */
export function isAiMusicFile(file: string): boolean {
  if (!file) return false;
  return path.dirname(path.resolve(file)) === musicCacheDir();
}

async function isCached(file: string): Promise<boolean> {
  return stat(file).then((entry) => entry.isFile() && entry.size > 0, () => false);
}

/** File của bài trong cache (tải nếu chưa có); lỗi mạng hay asset mất thì null. */
async function cachedTrackFile(track: MusicTrack): Promise<string | null> {
  const file = path.join(musicCacheDir(), path.basename(track.asset));
  if (await isCached(file)) return file;
  return downloadTo(track.url, file).then(() => file, () => null);
}

/**
 * Các bài `approved` của kênh, gom theo mood. Chỉ nhận bài đã duyệt (AC-5); bài tải lỗi bị bỏ (AC-7).
 * Không ném — mọi lỗi đọc thư viện hay tải đều thành "không có bài AI" để render lùi về kho cũ.
 */
export async function approvedTracksByMood(channel: string): Promise<AiTracksByMood> {
  const library = await readMusicLibrary(channel).catch(() => null);
  const approved = (library ?? []).filter((track) => track.status === "approved");
  if (!approved.length) return {};
  await mkdir(musicCacheDir(), { recursive: true });
  const files = await Promise.all(approved.map((track) => cachedTrackFile(track)));
  const table: AiTracksByMood = {};
  approved.forEach(({ mood }, index) => {
    const file = files[index];
    if (file) (table[mood] ??= []).push(file);
  });
  return table;
}
