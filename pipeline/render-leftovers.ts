import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const GH_TIMEOUT_MS = 120_000;
const CACHE_LIST_LIMIT = 100;

/** Tiền tố khoá cache Actions của một video: `render.yml` lưu `render-<video_id>-<run_id>`; dấu gạch cuối tránh quét nhầm video khác. */
export const renderCachePrefix = (videoId: number): string => `render-${videoId}-`;

/** Lấy id cache từ JSON của `gh cache list --json id`; dữ liệu rác thì bỏ qua. */
export function parseCacheIds(json: string): number[] {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry) => (typeof entry?.id === "number" ? [entry.id] : []));
  } catch {
    return [];
  }
}

function ghCredentials(): { repo: string } | null {
  const repo = process.env.GITHUB_REPOSITORY;
  return process.env.GITHUB_ACTIONS && repo && process.env.GH_TOKEN ? { repo } : null;
}

/**
 * Xoá release `video-<id>` (ảnh, giọng `tts-cache.tar`) và cache Actions `render-<id>-*` của video. Dùng khi viết lại truyện:
 * render.ts khôi phục ảnh/giọng từ hai nơi này nên để lại thì truyện mới bị dựng bằng ảnh của truyện cũ.
 * Không chạy trên Actions (thiếu GH_TOKEN) thì bỏ qua; lỗi gh khác "không có release" được ném ra để không viết lại nửa vời.
 */
export async function discardRenderLeftovers(videoId: number): Promise<void> {
  const credentials = ghCredentials();
  if (!credentials) {
    console.log(`  Video #${videoId}: không chạy trong GitHub Actions — bỏ qua xoá release/cache.`);
    return;
  }
  const { repo } = credentials;
  const tag = `video-${videoId}`;
  const hasRelease = await run("gh", ["release", "view", tag, "--repo", repo], { timeout: GH_TIMEOUT_MS }).then(() => true, () => false);
  if (hasRelease) await run("gh", ["release", "delete", tag, "--repo", repo, "--yes", "--cleanup-tag"], { timeout: GH_TIMEOUT_MS });
  const listed = await run("gh", ["cache", "list", "--repo", repo, "--key", renderCachePrefix(videoId), "--limit", String(CACHE_LIST_LIMIT), "--json", "id"], { timeout: GH_TIMEOUT_MS });
  for (const cacheId of parseCacheIds(listed.stdout)) await run("gh", ["cache", "delete", String(cacheId), "--repo", repo], { timeout: GH_TIMEOUT_MS });
  console.log(`  Video #${videoId}: đã xoá release và cache Actions của truyện cũ.`);
}
