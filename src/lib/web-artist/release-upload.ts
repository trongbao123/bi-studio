import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";
import {
  GITHUB_ACCEPT_HEADER, HTTP_POST, GITHUB_API_URL, GITHUB_CONFIG_MISSING_MESSAGE, GITHUB_UPLOADS_URL, VIDEO_RELEASE_TAG_PREFIX, WEB_ARTIST_RELEASE_NOTES,
} from "./constants/web-artist.constant";
import type { WebImageUpload } from "./queue.types";

/** Quyền gọi GitHub của server. */
interface GithubAccess {
  /** `owner/repo` của kho Studio. */
  repo: string;
  /** Header xác thực cho mọi lời gọi. */
  headers: Record<string, string>;
}

/**
 * Đọc cấu hình GitHub từ môi trường server.
 * @returns repo và header xác thực
 * @throws khi thiếu GH_TOKEN hoặc GH_REPO
 */
function githubAccess(): GithubAccess {
  const token = process.env.GH_TOKEN;
  const repo = process.env.GH_REPO;
  if (!token || !repo) {
    throw new Error(GITHUB_CONFIG_MISSING_MESSAGE);
  }

  return { repo, headers: { Authorization: `Bearer ${token}`, Accept: GITHUB_ACCEPT_HEADER } };
}

/**
 * Release `video-<id>`: dùng cái sẵn có, chưa có thì tạo.
 * @param videoId - video
 * @param access - quyền gọi GitHub
 * @returns id release
 */
async function findOrCreateRelease(videoId: number, access: GithubAccess): Promise<number> {
  const tag = `${VIDEO_RELEASE_TAG_PREFIX}${videoId}`;
  const found = await fetch(`${GITHUB_API_URL}/repos/${access.repo}/releases/tags/${tag}`, { headers: access.headers });
  if (found.ok) {
    const release = (await found.json()) as { id: number };

    return release.id;
  }

  const created = await fetch(`${GITHUB_API_URL}/repos/${access.repo}/releases`, {
    method: HTTP_POST,
    headers: { ...access.headers, "Content-Type": "application/json" },
    body: JSON.stringify({ tag_name: tag, name: tag, body: WEB_ARTIST_RELEASE_NOTES }),
  });
  if (!created.ok) {
    throw new Error(`Tạo release ${tag} lỗi: ${created.status}`);
  }

  const release = (await created.json()) as { id: number };

  return release.id;
}

/**
 * Đẩy một ảnh lên release `video-<id>` rồi ghép `{tên: id asset}` vào `videos.assets` (cùng quy ước với pipeline).
 * Có asset cũ cùng tên thì xoá trước để GitHub không báo trùng tên.
 * @param upload - video, tên asset, nội dung, kiểu nội dung
 * @returns id asset mới
 * @throws khi thiếu cấu hình hoặc GitHub từ chối
 */
export async function uploadWebImage(upload: WebImageUpload): Promise<number> {
  const { videoId, name, bytes, contentType } = upload;
  const access = githubAccess();
  const releaseId = await findOrCreateRelease(videoId, access);
  const [video] = await db().select({ assets: videos.assets }).from(videos).where(eq(videos.id, videoId));
  const oldAssetId = video?.assets[name];
  if (oldAssetId) {
    await fetch(`${GITHUB_API_URL}/repos/${access.repo}/releases/assets/${oldAssetId}`, { method: "DELETE", headers: access.headers });
  }

  const uploadUrl = `${GITHUB_UPLOADS_URL}/repos/${access.repo}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`;
  const uploaded = await fetch(uploadUrl, {
    method: HTTP_POST,
    headers: { ...access.headers, "Content-Type": contentType, "Content-Length": String(bytes.length) },
    body: new Uint8Array(bytes),
  });
  if (!uploaded.ok) {
    throw new Error(`Upload ${name} lỗi: ${uploaded.status}`);
  }

  const { id } = (await uploaded.json()) as { id: number };
  const merged = sql`${videos.assets} || ${JSON.stringify({ [name]: id })}::jsonb`;
  await db().update(videos).set({ assets: merged }).where(eq(videos.id, videoId));

  return id;
}
