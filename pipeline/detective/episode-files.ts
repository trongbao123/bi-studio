import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Tăng số này khi bộ dựng đổi tới mức file trung gian cũ không dùng lại được. */
const BUILDER_VERSION = 2;
const KEY_LENGTH = 10;
const VIDEO_ID = /^[1-9]\d*$/;
const TRIAL_ID = /^thu-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const GH_ATTEMPTS = 3;
const RETRY_WAIT_MS = 5000;
const OUTPUT_LIMIT_BYTES = 16_777_216;
const ASSET_ID = /\/(\d+)$/;

/** Tag release giữ file của tập: `video-<mã>` hoặc `thu-<tên>` khi chạy thử. */
export type EpisodeId = `video-${string}` | `thu-${string}`;

/** Một file trên release. */
export interface ReleaseFile {
  /** Mã asset của GitHub. */
  id: number;
  /** Tên file. */
  name: string;
}

/** Các file cần lấy hoặc cất. */
export interface FileRequest {
  /** Release của tập. */
  tag: string;
  /** Tên file; với lượt cất là đường dẫn trên đĩa. */
  files: readonly string[];
  /** Thư mục nhận file tải về. */
  directory?: string;
}

/**
 * Khoá nội dung của tập: sửa một chữ thì đổi, nên file dựng từ chữ cũ không bị dùng lại.
 * @param script - kịch bản đã duyệt
 * @returns mười ký tự hex
 */
export function episodeKey(script: string): string {
  const normalized = script.replace(/\r\n?/g, "\n");

  return createHash("sha256").update(`${BUILDER_VERSION}\n${normalized}`).digest("hex").slice(0, KEY_LENGTH);
}

/**
 * Đổi mã nhận từ workflow thành tag release.
 * @param id - mã video hoặc `thu-<tên>`
 * @returns tag release của tập
 * @throws Error khi mã sai khuôn
 */
export function episodeTag(id: string): EpisodeId {
  if (VIDEO_ID.test(id)) {
    return `video-${id}`;
  }

  if (TRIAL_ID.test(id)) {
    return id as EpisodeId;
  }

  throw new Error("Mã video phải là số, hoặc thu-<tên> khi chạy thử.");
}

const errorText = (error: unknown) => {
  const { stderr = "", message = String(error) } = error as { stderr?: string; message?: string };

  return stderr || message;
};

const isNotFound = (error: unknown) => /not found|no assets match/i.test(errorText(error));

/** Gọi gh, thử lại khi mạng chập chờn; "not found" thì báo ngay vì thử lại cũng vậy. */
async function gh(args: readonly string[]): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const { stdout } = await run("gh", args, { maxBuffer: OUTPUT_LIMIT_BYTES });

      return stdout;
    } catch (error) {
      if (isNotFound(error) ||attempt === GH_ATTEMPTS) {
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, RETRY_WAIT_MS * attempt));
    }
  }
}

/**
 * Các file đang có trên release của tập.
 * @param tag - release
 * @returns mã và tên từng file
 */
export async function listFiles(tag: string): Promise<ReleaseFile[]> {
  const output = await gh(["release", "view", tag, "--json", "assets"]);
  const { assets } = JSON.parse(output) as { assets: { name: string; apiUrl: string }[] };

  return assets.map(({ name, apiUrl }) => ({ name, id: Number(ASSET_ID.exec(apiUrl)?.[1]) }));
}

/**
 * Tạo release nháp nếu chưa có; nháp thì người ngoài repo không thấy.
 * @param tag - release của tập
 */
export async function ensureDraftRelease(tag: string): Promise<void> {
  try {
    await listFiles(tag);
  } catch (error) {
    if (!/release not found/i.test(errorText(error))) {
      throw error;
    }

    await gh(["release", "create", tag, "--draft", "--title", tag, "--notes", "Trinh thám"]);
  }
}

/**
 * Tải file về máy, ghi đè bản cũ.
 * @param request - release, tên file và thư mục
 */
export async function downloadFiles({ tag, files, directory = "." }: FileRequest): Promise<void> {
  const patterns = files.flatMap((name) => ["--pattern", name]);
  await gh(["release", "download", tag, "--clobber", "--dir", directory, ...patterns]);
}

/**
 * Cất file lên release, thay bản cùng tên.
 * @param request - release và đường dẫn các file
 */
export async function uploadFiles({ tag, files }: FileRequest): Promise<void> {
  await gh(["release", "upload", tag, ...files, "--clobber"]);
}

/**
 * Xoá các file theo điều kiện tên; file đã mất từ trước coi như xoá xong.
 * @param tag - release
 * @param shouldRemove - trả true cho tên cần xoá
 */
export async function removeFiles(tag: string, shouldRemove: (name: string) => boolean): Promise<void> {
  const files = await listFiles(tag);
  for (const { id } of files.filter(({ name }) => shouldRemove(name))) {
    await gh(["api", "--method", "DELETE", `repos/{owner}/{repo}/releases/assets/${id}`]).catch((error: unknown) => {
      if (!isNotFound(error)) {
        throw error;
      }
    });
  }
}
