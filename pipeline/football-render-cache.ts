import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import { FOOTBALL_RENDER_ROOT } from "@/lib/football/constants/publication.constant";

/** Thư mục dựng của một video. */
export const footballRenderDir = (videoId: number) => path.resolve(FOOTBALL_RENDER_ROOT, String(videoId));

/** Xoá thư mục dựng của một video đã xong hoặc bị bỏ. */
export async function discardFootballRenderDir(videoId: number): Promise<void> {
  const dir = footballRenderDir(videoId);
  await rm(dir, { recursive: true, force: true });
}

/**
 * Chỉ giữ thư mục của video đang làm, để cache của workflow không cộng dồn video khác.
 * @param videoId - video đang làm
 */
export async function pruneFootballRenderDirs(videoId: number): Promise<void> {
  const root = path.resolve(FOOTBALL_RENDER_ROOT);
  const names = await readdir(root);
  const others = names.filter((name) => name !== String(videoId));
  const removals = others.map((name) => rm(path.join(root, name), { recursive: true, force: true }));
  await Promise.all(removals);
}
