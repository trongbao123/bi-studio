import { execFile } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";

const run = promisify(execFile);
const RELEASE_DOWNLOAD_TIMEOUT_MS = 1_800_000;

const TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".mp4": "video/mp4",
  ".m4a": "audio/mp4",
  ".txt": "text/plain; charset=utf-8",
};

function gh() {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GH_TOKEN;
  return process.env.GITHUB_ACTIONS && repo && token ? { repo, token } : null;
}

/**
 * Release `video-<id>` chứa mọi file của video. Tạo từ đầu job để upload ảnh/giọng ngay khi xong (màn flow thấy liền).
 * `fresh`: xoá release và danh sách asset cũ — dùng khi render lại video chưa đăng YouTube.
 * Không chạy trên GitHub Actions thì trả null (không upload).
 */
export async function ensureRelease(videoId: number, fresh: boolean): Promise<number | null> {
  const g = gh();
  if (!g) {
    console.log("Không chạy trong GitHub Actions — bỏ qua upload release.");
    return null;
  }
  const tag = `video-${videoId}`;
  if (fresh) {
    await run("gh", ["release", "delete", tag, "--repo", g.repo, "--yes", "--cleanup-tag"]).catch(() => {});
    await db().update(videos).set({ assets: {} }).where(eq(videos.id, videoId));
  } else {
    const found = await run("gh", ["api", `repos/${g.repo}/releases/tags/${tag}`, "--jq", ".id"]).catch(() => null);
    if (found) return Number(found.stdout.trim());
  }
  await run("gh", ["release", "create", tag, "--repo", g.repo, "--title", tag, "--notes", "Bi-Studio render"]);
  const { stdout } = await run("gh", ["api", `repos/${g.repo}/releases/tags/${tag}`, "--jq", ".id"]);
  return Number(stdout.trim());
}

/** Tên tạm để upload bản mới khi tên đích còn asset cũ (GitHub trả 422 nếu trùng tên). */
export function stagingAssetName(name: string, stamp = Date.now()): string {
  const ext = path.extname(name);
  return `${name.slice(0, name.length - ext.length)}.new-${stamp}${ext}`;
}

/**
 * Upload 1 file vào release rồi ghép `{tên: asset id}` vào `videos.assets`.
 * Có asset cũ cùng tên: upload bản mới dưới tên tạm, ghi DB theo id mới, chỉ SAU ĐÓ xoá bản cũ và đổi tên bản mới
 * (upload lỗi thì asset cũ còn nguyên; đổi tên lỗi thì id vẫn đúng, chỉ tên trên release còn tên tạm).
 */
export async function uploadAsset(videoId: number, releaseId: number | null, file: string, name = path.basename(file)) {
  return storeAsset({ videoId, releaseId, file, name });
}

/** Một file cần cất lên release. */
export interface AssetUpload {
  /** Video nhận asset. */
  videoId: number;
  /** Release đích; null thì bỏ qua. */
  releaseId: number | null;
  /** File trên đĩa. */
  file: string;
  /** Tên asset, mặc định theo tên file. */
  name?: string;
  /** Huỷ kết nối đang gửi. */
  signal?: AbortSignal;
}

/**
 * Như `uploadAsset` nhưng huỷ được giữa chừng.
 *
 * @param upload - File, release đích và tín hiệu huỷ.
 * @returns Id asset, undefined khi không chạy trên Actions.
 */
export async function uploadAssetWithSignal(upload: AssetUpload) {
  return storeAsset(upload);
}

async function storeAsset({ videoId, releaseId, file, name = path.basename(file), signal }: AssetUpload) {
  const g = gh();
  if (!g || !releaseId) return;

  const headers = { Authorization: `Bearer ${g.token}`, Accept: "application/vnd.github+json" };
  const rows = await db().select({ assets: videos.assets }).from(videos).where(eq(videos.id, videoId));
  const old = rows.at(0)?.assets[name];
  const uploadName = old ? stagingAssetName(name) : name;

  const size = (await stat(file)).size;
  const contentType = TYPES[path.extname(name)] ?? "application/octet-stream";
  const uploadResponse = await fetch(`https://uploads.github.com/repos/${g.repo}/releases/${releaseId}/assets?name=${encodeURIComponent(uploadName)}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": contentType, "Content-Length": String(size) },
    body: Readable.toWeb(createReadStream(file)) as ReadableStream,
    duplex: "half",
    signal,
  } as RequestInit);
  if (!uploadResponse.ok) throw new Error(`Upload ${name} lỗi: ${uploadResponse.status} ${(await uploadResponse.text()).slice(0, 200)}`);
  const { id } = (await uploadResponse.json()) as { id: number };
  await db()
    .update(videos)
    .set({ assets: sql`${videos.assets} || ${JSON.stringify({ [name]: id })}::jsonb` })
    .where(eq(videos.id, videoId));
  if (old) {
    await requestStatus({ url: `https://api.github.com/repos/${g.repo}/releases/assets/${old}`, init: { method: DELETE_METHOD, headers, signal } });
    const renameHeaders = { ...headers, "Content-Type": "application/json" };
    const renameBody = JSON.stringify({ name });
    const renameInit = { method: "PATCH", headers: renameHeaders, body: renameBody, signal };
    const renamed = await requestStatus({ url: `https://api.github.com/repos/${g.repo}/releases/assets/${id}`, init: renameInit });
    if (!isSuccess(renamed)) console.warn(`⚠ Release #${videoId}: chưa đổi được ${uploadName} → ${name} (${renamed || "mạng"}) — DB vẫn trỏ đúng id ${id}`);
  }
  return id;
}

/** Tên trên release tương ứng với bản dài hiện tại, kể cả khi bản chỉnh tay được cất dưới tên riêng. */
export function canonicalLongAssetName(assets: Readonly<Record<string, number>>): string {
  const id = assets["long.mp4"];
  return Object.keys(assets).find((name) => /^(?:edit-export-\d+(?:-[a-f0-9]{32})?|owner-revision-[0-9a-f-]+)\.mp4$/.test(name) && assets[name] === id) ?? "long.mp4";
}

/** Resolve the release filename for the asset ID selected by the history finisher. */
export function canonicalThumbnailAssetName(assets: Readonly<Record<string, number>>): string {
  const id = assets["thumbnail.jpg"];
  return Object.keys(assets).find((name) => /^(?:history|football)-thumbnail-[0-9a-f-]+\.jpg$/.test(name) && assets[name] === id) ?? "thumbnail.jpg";
}

/** Stream the selected immutable release asset into a caller-owned staging file. */
export async function downloadReleaseAsset(assetId: number, file: string): Promise<void> {
  const releaseCredentials = gh();
  if (!releaseCredentials) throw new Error("Thiếu cấu hình tải video từ GitHub Release.");
  if (!Number.isSafeInteger(assetId) || assetId < 1) throw new Error("Mã bản xuất trên GitHub Release không hợp lệ.");
  const downloadSignal = AbortSignal.timeout(RELEASE_DOWNLOAD_TIMEOUT_MS);
  const assetResponse = await fetch(`https://api.github.com/repos/${releaseCredentials.repo}/releases/assets/${assetId}`, {
    headers: { Authorization: `Bearer ${releaseCredentials.token}`, Accept: "application/octet-stream" },
    signal: downloadSignal,
  });
  if (!assetResponse.ok || !assetResponse.body) throw new Error(`Không tải được bản xuất ${assetId} (${assetResponse.status}).`);
  await pipeline(Readable.fromWeb(assetResponse.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(file), { signal: downloadSignal });
}

/**
 * Link tải công khai có chữ ký (hết hạn ~5 phút) của 1 asset trong repo private — để dịch vụ ngoài (vidIQ) đọc ảnh mà không cần token.
 * GitHub trả 302 tới objects.githubusercontent.com kèm chữ ký; ta lấy chính link đó. Không có asset / không chạy trên Actions → null.
 */
export async function signedAssetUrl(videoId: number, name: string): Promise<string | null> {
  const g = gh();
  if (!g) return null;
  const [v] = await db().select({ assets: videos.assets }).from(videos).where(eq(videos.id, videoId));
  const assetId = v?.assets[name];
  if (!assetId) return null;
  const res = await fetch(`https://api.github.com/repos/${g.repo}/releases/assets/${assetId}`, {
    headers: { Authorization: `Bearer ${g.token}`, Accept: "application/octet-stream" },
    redirect: "manual",
  });
  return res.headers.get("location");
}

/**
 * Máy render không còn ảnh (cache Actions mất / truyện sửa) mà release cũ còn ảnh → tải về để dùng lại, khỏi vẽ lại.
 * Ảnh Short (`short-img-*`) về `shortDir`. Trả số ảnh tải được (0 nếu không có release hoặc không chạy trên Actions).
 */
export async function restoreImages(videoId: number, dir: string, shortDir: string): Promise<number> {
  const g = gh();
  if (!g) return 0;
  const tag = `video-${videoId}`;
  const get = (pattern: string, to: string) =>
    run("gh", ["release", "download", tag, "--repo", g.repo, "-p", pattern, "-D", to, "--skip-existing"]).catch(() => null);
  await get("long-img-*", dir);
  await get("short-img-*", shortDir);
  const restoredPlanFiles = await restorePlanCache(videoId, dir);
  if (restoredPlanFiles) console.log("  Khôi phục kế hoạch cảnh từ release");
  const { readdir } = await import("node:fs/promises");
  const count = async (d: string) => (await readdir(d).catch(() => [] as string[])).filter((f) => /-img-\d+\.jpg$/.test(f)).length;
  return (await count(dir)) + (await count(shortDir));
}

/** File giọng gốc đáng giữ (đã trả tiền ivoi / tốn lượt Gemini) — bỏ bản đổi nhịp (-x0.9…) và file tạm (dựng lại được, không tốn tiền). */
const isPaidTts = (f: string) => /^tts-.*\.wav$/.test(f) && !/-x[\d.]+\.wav$|\.tmp\.wav$/.test(f);

/**
 * Giọng đọc đã trả tiền lưu vào release (`tts-cache.tar`) — cache Actions chỉ 10GB/repo, video 90 phút 5–7GB nên cache
 * đẩy nhau ra và job chết giữa chừng (timeout) không kịp lưu → lần sau đọc lại = trả tiền lại (#88 ngày 19/11/2026).
 */
export async function saveTts(videoId: number, releaseId: number | null, dir: string) {
  if (!gh() || !releaseId) return;
  const { readdir } = await import("node:fs/promises");
  // Kèm kịch bản phân vai: mất nó thì AI chia lời lại khác → đoạn không khớp file/job cũ → đọc lại (trả tiền).
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => isPaidTts(f) || /^voice-script.*\.json$/.test(f));
  // Giọng mở đầu kiểu Short (thư mục cold/) cũng đã trả tiền.
  files.push(...(await readdir(path.join(dir, "cold")).catch(() => [] as string[])).filter(isPaidTts).map((f) => `cold/${f}`));
  if (!files.length) return;
  const tar = path.join(dir, "tts-cache.tar");
  await run("tar", ["-cf", tar, "-C", dir, ...files], { maxBuffer: 1 << 26 });
  await uploadAsset(videoId, releaseId, tar);
  console.log(`  Đã lưu ${files.length} file giọng vào release (không phải đọc lại nếu job sau mất cache)`);
}

/** Chưa có file giọng (cache mất) mà release còn `tts-cache.tar` → tải về TRƯỚC khi ensureRelease xoá release. Trả số file. */
export async function restoreTts(videoId: number, dir: string): Promise<number> {
  const g = gh();
  if (!g) return 0;
  const { readdir } = await import("node:fs/promises");
  const have = async () =>
    (await readdir(dir).catch(() => [] as string[])).filter(isPaidTts).length + (await readdir(path.join(dir, "cold")).catch(() => [] as string[])).filter(isPaidTts).length;
  const before = await have();
  const got = await run("gh", ["release", "download", `video-${videoId}`, "--repo", g.repo, "-p", "tts-cache.tar", "-D", dir, "--clobber"]).catch(() => null);
  if (!got) return 0;
  // -k: không ghi đè file đã có (bản trong cache Actions mới hơn hoặc bằng).
  await run("tar", ["-xkf", path.join(dir, "tts-cache.tar"), "-C", dir]).catch(() => null);
  return (await have()) - before;
}

/** Gói kế hoạch cảnh lên release cạnh ảnh. */
export const PLAN_CACHE_TAR = "plan-cache.tar";
const TAR_OUTPUT_MAX_BYTES = 67_108_864;
const TAR_LISTING_MAX_BYTES = 16_777_216;
const HTTP_NOT_FOUND = 404;
const HTTP_OK = 200;
const HTTP_REDIRECT = 300;
const RELEASE_API_TIMEOUT_MS = 15_000;
const ASSETS_PER_PAGE = 100;
const PURGE_CONCURRENCY = 6;
const DELETE_METHOD = "DELETE";

/**
 * File kế hoạch cảnh của video dài: nhãn kế hoạch ảnh (`long-plan.tag`), nhãn nội dung truyện (`content.tag`), cảnh do AI đạo diễn
 * chia và câu thoại mở đầu đã chọn. Tên phẳng, không thư mục con — cũng là bộ lọc khi giải nén.
 */
const isPlanCacheFile = (f: string) => /^(long-plan\.tag|content\.tag|(life-director|hook-line-|long-scenes-)[\w.-]*\.json)$/.test(f);

/** Ảnh/đoạn dựng của kế hoạch cảnh cũ trên release (không gồm `long.mp4` — bản video đã dựng/đăng). */
const isStalePlanAsset = (name: string) => /^long-(img-\d+\.jpg|seg|shot|group|silent|clip|i2v)/.test(name);

/** Tên các member là FILE THƯỜNG trong kết quả `tar -tv` (dòng bắt đầu bằng "-"); loại symlink/hardlink/thư mục. */
const regularMembers = (verboseListing: string) =>
  verboseListing.split(/\r?\n/).filter((line) => line.startsWith("-")).map((line) => line.trim().split(/\s+/).at(-1) ?? "");

/** Đóng `plan-cache.tar` trong `dir` từ các file kế hoạch cảnh đang có; không có file nào thì null. */
export async function packPlanCache(dir: string): Promise<string | null> {
  const { readdir } = await import("node:fs/promises");
  const files = (await readdir(dir).catch(() => [] as string[])).filter(isPlanCacheFile);
  if (!files.length) return null;
  // cwd = dir để tên file trong tar là tên phẳng và không lẫn ổ đĩa Windows ("C:" bị tar GNU hiểu là máy từ xa).
  await run("tar", ["-cf", PLAN_CACHE_TAR, ...files], { cwd: dir, maxBuffer: TAR_OUTPUT_MAX_BYTES });
  return path.join(dir, PLAN_CACHE_TAR);
}

/**
 * Giải `plan-cache.tar` nằm trong `dir` ra chính `dir`. Chỉ lấy file phẳng đúng loại kế hoạch (bỏ đường dẫn tuyệt đối, `..`,
 * thư mục con, symlink/hardlink) và GHI ĐÈ file đã có: bước khôi phục chỉ chạy khi máy không có ảnh nên file kế hoạch local
 * còn lại là của lượt khác. Trả số file kế hoạch đã giải (0 nếu không có tar).
 */
export async function unpackPlanCache(dir: string): Promise<number> {
  const listing = await run("tar", ["-tvf", PLAN_CACHE_TAR], { cwd: dir, maxBuffer: TAR_LISTING_MAX_BYTES }).catch(() => null);
  if (!listing) return 0;
  const safeMembers = regularMembers(listing.stdout).filter(isPlanCacheFile);
  if (!safeMembers.length) return 0;
  const extracted = await run("tar", ["-xf", PLAN_CACHE_TAR, ...safeMembers], { cwd: dir }).catch(() => null);
  return extracted ? safeMembers.length : 0;
}

/**
 * Nhãn kế hoạch (`long-plan.tag`) đang nằm trong `plan-cache.tar` trên release; null khi release chưa có gói. Tải gói (vài KB) thay vì
 * tách nhãn thành asset riêng: không thêm asset/lượt upload và không đổi định dạng khôi phục. Lỗi tải thì ném (không đoán).
 */
async function readReleasePlanTag(assets: Readonly<Record<string, number>>): Promise<string | null> {
  const assetId = assets[PLAN_CACHE_TAR];
  if (!assetId) return null;
  const sandbox = await mkdtemp(path.join(tmpdir(), "plan-tag-"));
  try {
    await downloadReleaseAsset(assetId, path.join(sandbox, PLAN_CACHE_TAR));
    const member = await run("tar", ["-xOf", PLAN_CACHE_TAR, "long-plan.tag"], { cwd: sandbox }).catch(() => null);
    return member?.stdout ?? null;
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
}

/** Các asset cần gỡ khỏi release và `videos.assets`. */
export interface AssetRemoval {
  /** Video giữ asset. */
  videoId: number;
  /** Tên asset cần gỡ. */
  names: string[];
  /** Tên và id asset. */
  assets: Readonly<Record<string, number>>;
  /** Số lệnh xoá chạy cùng lúc; mặc định tuần tự. */
  concurrency?: number;
}

function isSuccess(status: number): boolean {
  return status >= HTTP_OK && status < HTTP_REDIRECT;
}

async function requestStatus({ url, init }: { url: string; init: RequestInit }): Promise<number> {
  try {
    const githubResponse = await fetch(url, init);

    return githubResponse.status;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`⚠ GitHub ${init.method} lỗi mạng: ${reason}`);

    return 0;
  }
}

/**
 * Xoá asset khỏi release rồi gỡ khoá của những file đã xoá được bằng SQL nguyên tử.
 *
 * @param removal - Video, tên và id asset, số luồng.
 * @throws Error khi còn file không xoá được (khoá của file đó được giữ).
 */
export async function removeReleaseAssets({ videoId, names, assets, concurrency = 1 }: AssetRemoval): Promise<void> {
  const g = gh();
  if (!g) return;

  const headers = { Authorization: `Bearer ${g.token}`, Accept: "application/vnd.github+json" };
  const removed: string[] = [];
  const failed: string[] = [];
  const queue = [...names];
  const drain = async () => {
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      const signal = AbortSignal.timeout(RELEASE_API_TIMEOUT_MS);
      const url = `https://api.github.com/repos/${g.repo}/releases/assets/${assets[name]}`;
      const status = await requestStatus({ url, init: { method: DELETE_METHOD, headers, signal } });
      const isGone = isSuccess(status) || status === HTTP_NOT_FOUND;
      if (isGone) {
        removed.push(name);
      } else {
        failed.push(`${name} (${status || "mạng"})`);
      }
    }
  };
  const workers = Array.from({ length: concurrency }, drain);
  await Promise.all(workers);
  if (removed.length) {
    const orderedKeys = names.filter((name) => removed.includes(name)).map((name) => sql`${name}`);
    const removedKeys = sql.join(orderedKeys, sql`, `);
    await db().update(videos).set({ assets: sql`${videos.assets} - ARRAY[${removedKeys}]::text[]` }).where(eq(videos.id, videoId));
  }
  if (failed.length) {
    throw new Error(`Xoá khỏi release lỗi: ${failed.join(", ")}`);
  }
}

/**
 * Mọi asset đang có trên release của video, đọc hết các trang.
 *
 * @param videoId - Video.
 * @returns Tên và id; rỗng khi chưa có release hoặc không chạy trên Actions.
 */
export async function listReleaseAssets(videoId: number): Promise<Record<string, number>> {
  const g = gh();
  if (!g) return {};

  const headers = { Authorization: `Bearer ${g.token}`, Accept: "application/vnd.github+json" };
  const read = async (route: string): Promise<unknown> => {
    const signal = AbortSignal.timeout(RELEASE_API_TIMEOUT_MS);
    const response = await fetch(`https://api.github.com/repos/${g.repo}/releases/${route}`, { headers, signal });
    if (response.status === HTTP_NOT_FOUND) return null;
    if (!response.ok) throw new Error(`Đọc release lỗi: ${response.status}`);

    return response.json();
  };
  const release = await read(`tags/video-${videoId}`) as { id: number } | null;
  const listed: Record<string, number> = {};
  if (!release) return listed;

  for (let page = 1; ; page++) {
    const batch = (await read(`${release.id}/assets?per_page=${ASSETS_PER_PAGE}&page=${page}`) ?? []) as { id: number; name: string }[];
    const pageAssets = batch.map((asset) => [asset.name, asset.id] as const);
    Object.assign(listed, Object.fromEntries(pageAssets));
    if (batch.length < ASSETS_PER_PAGE) return listed;
  }
}

type PurgePlanAssetsInput = { videoId: number; staleNames: string[]; assets: Readonly<Record<string, number>> };

/**
 * Xoá khỏi release (và `videos.assets`) ảnh/đoạn dựng của kế hoạch cũ. Lỗi xoá bất kỳ asset nào thì ném:
 * nhãn mới không được lên release khi release còn ảnh của kế hoạch cũ (lượt sau khôi phục sẽ thấy nhãn khớp và giữ ảnh sai cảnh).
 */
async function purgeStalePlanAssets(o: PurgePlanAssetsInput): Promise<void> {
  if (!gh()) return;

  await removeReleaseAssets({ videoId: o.videoId, names: o.staleNames, assets: o.assets, concurrency: PURGE_CONCURRENCY });
  console.log(`  Kế hoạch cảnh đổi — đã xoá ${o.staleNames.length} ảnh/đoạn cũ khỏi release`);
}

/**
 * Lưu kế hoạch cảnh lên release: mất cache Actions thì lượt sau vẫn biết ảnh đã vẽ thuộc kế hoạch nào (không xoá oan, không vẽ lại).
 * MỖI lượt so nhãn đang nằm trên release với nhãn local; khác nhau (hoặc release chưa có nhãn mà đang có ảnh) thì xoá ảnh/đoạn của
 * kế hoạch cũ trước, xoá xong mới đẩy nhãn mới. Xoá lỗi → ném, release giữ nhãn cũ nên lần khôi phục sau xoá ảnh local (an toàn).
 */
export async function savePlanCache(videoId: number, releaseId: number | null, dir: string) {
  if (!gh() || !releaseId) return;
  const tar = await packPlanCache(dir);
  if (!tar) return;
  const [video] = await db().select({ assets: videos.assets }).from(videos).where(eq(videos.id, videoId));
  const assets = video?.assets ?? {};
  const staleNames = Object.keys(assets).filter(isStalePlanAsset);
  if (staleNames.length) {
    const localTag = await readFile(path.join(dir, "long-plan.tag"), "utf8").catch(() => null);
    if ((await readReleasePlanTag(assets)) !== localTag) await purgeStalePlanAssets({ videoId, staleNames, assets });
  }
  await uploadAsset(videoId, releaseId, tar);
  console.log("  Đã lưu kế hoạch cảnh vào release (cache mất vẫn giữ được ảnh đã vẽ)");
}

/** Tải `plan-cache.tar` của release về `dir` rồi giải ra — gọi TRƯỚC khi ensureRelease xoá release. Trả số file kế hoạch khôi phục. */
export async function restorePlanCache(videoId: number, dir: string): Promise<number> {
  const g = gh();
  if (!g) return 0;
  const got = await run("gh", ["release", "download", `video-${videoId}`, "--repo", g.repo, "-p", PLAN_CACHE_TAR, "-D", dir, "--clobber"]).catch(() => null);
  return got ? unpackPlanCache(dir) : 0;
}

/** Giới hạn 1 file trên GitHub Release là 2 GiB; chừa biên. */
export const RELEASE_MAX_BYTES = 1.9 * 1024 ** 3;
/** Mục tiêu khi phải nén lại: ~1,8 GB. */
const SHRINK_TARGET_BYTES = 1.8e9;
const MAX_RELEASE_VIDEO_BPS = 5_000_000;

/** Bitrate video (bit/giây) để file `seconds` giây vừa `target` byte, trừ phần tiếng; sàn 1,2 Mbps để không vỡ hình. */
export function shrinkBitrate(seconds: number, target = SHRINK_TARGET_BYTES, audioBps = 192_000) {
  const availableVideoBps = Math.floor((target * 8) / Math.max(1, seconds) - audioBps);
  return Math.min(MAX_RELEASE_VIDEO_BPS, Math.max(1_200_000, availableVideoBps));
}

/**
 * Video quá 2 GiB thì GitHub từ chối (422 "size") và job mất trắng bản đã dựng (#91: 2.243 MB sau ~2 giờ dựng, 22/11/2026).
 * File vượt RELEASE_MAX_BYTES → mã hoá lại hình theo bitrate tính từ thời lượng (tiếng giữ nguyên), trả đường dẫn file mới.
 */
export async function fitForRelease(file: string, seconds: number): Promise<string> {
  const { stat } = await import("node:fs/promises");
  const size = (await stat(file)).size;
  if (size <= RELEASE_MAX_BYTES) return file;
  const { ffmpeg } = await import("./ffmpeg");
  const bps = shrinkBitrate(seconds);
  const out = file.replace(/\.mp4$/, "-fit.mp4");
  console.log(`  File ${(size / 1e6).toFixed(0)} MB vượt giới hạn 2 GB của release — nén lại ở ${(bps / 1e6).toFixed(2)} Mbps`);
  await ffmpeg(["-y", "-i", file, "-c:v", "libx264", "-preset", "veryfast", "-b:v", String(bps), "-maxrate", String(Math.round(bps * 1.4)), "-bufsize", String(bps * 2), "-c:a", "copy", "-movflags", "+faststart", out]);
  console.log(`  Sau khi nén: ${((await stat(out)).size / 1e6).toFixed(0)} MB`);
  return out;
}
