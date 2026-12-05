import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { constants, createReadStream, createWriteStream } from "node:fs";
import { copyFile, link, mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ManualSource } from "@/lib/crew/edl-draft";
import { promisify } from "node:util";
import { signedAssetUrl, uploadAsset } from "./release";

const run = promisify(execFile);
const CHUNK_BYTES = 1_800_000_000;
const ARCHIVE_NAME = "source.tar";
const MANIFEST_NAME = "source.json";
const AES_KEY_BYTES = 32;
const GCM_NONCE_BYTES = 12;

type AssetIdentity = { videoId: number; assetId: number };

function archiveKey(): Buffer {
  const secret = process.env.SECRETS_KEY;
  if (!secret) throw new Error("Thiếu SECRETS_KEY để bảo vệ dữ liệu nguồn.");
  return Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), "bi-studio/edl-source/v1", AES_KEY_BYTES));
}

function archiveIdentity({ videoId, assetId }: AssetIdentity): Buffer {
  return Buffer.from(`studio/edit/${videoId}/${assetId}`);
}

type BundleSource = { videoId: number; releaseId: number; assetId: number; files: Readonly<Record<string, string>>; manifest: unknown };
type ArchiveUpload = Pick<BundleSource, "videoId" | "releaseId" | "assetId"> & { archive: string; dir: string };
type Bundle = NonNullable<ManualSource["bundle"]>;

async function archiveParts({ videoId, releaseId, assetId, archive, dir }: ArchiveUpload): Promise<Bundle["parts"]> {
  const { size } = await stat(archive);
  const parts: Bundle["parts"] = [];
  for (let start = 0; start < size; start += CHUNK_BYTES) {
    const name = `edit-source-${assetId}-${parts.length}.enc`;
    const part = path.join(dir, name);
    await pipeline(
      createReadStream(archive, { start, end: Math.min(start + CHUNK_BYTES, size) - 1 }),
      createWriteStream(part),
    );
    const id = await uploadAsset(videoId, releaseId, part);
    await rm(part);
    if (!id) throw new Error("Không lưu được một phần dữ liệu nguồn.");
    parts.push({ name, id });
  }
  return parts;
}

/** Đóng gói các đầu vào đã dùng cho bản xuất hiện hành, riêng theo ID asset long.mp4. */
export async function archiveManualInput({ videoId, releaseId, assetId, files, manifest }: BundleSource): Promise<Bundle> {
  const dir = await mkdtemp(path.join(tmpdir(), "edl-source-"));
  try {
    const sourceDir = path.join(dir, "input");
    await mkdir(sourceDir);
    for (const [name, file] of Object.entries(files)) {
      if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name)) throw new Error(`Tên nguồn không hợp lệ: ${name}`);
      const target = path.join(sourceDir, name);
      await link(file, target).catch(() => copyFile(file, target, constants.COPYFILE_EXCL));
    }
    await writeFile(path.join(sourceDir, MANIFEST_NAME), JSON.stringify(manifest));
    const archive = path.join(dir, ARCHIVE_NAME);
    const iv = randomBytes(GCM_NONCE_BYTES);
    const cipher = createCipheriv("aes-256-gcm", archiveKey(), iv);
    cipher.setAAD(archiveIdentity({ videoId, assetId }));
    await run("tar", ["-cf", ARCHIVE_NAME, "-C", "input", ...Object.keys(files), MANIFEST_NAME], { cwd: dir });
    const encrypted = path.join(dir, "source.enc");
    await pipeline(createReadStream(archive), cipher, createWriteStream(encrypted));
    await rm(archive);
    const parts = await archiveParts({ videoId, releaseId, assetId, archive: encrypted, dir });
    return { parts, iv: iv.toString("hex"), tag: cipher.getAuthTag().toString("hex") };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

type BundleDownload = AssetIdentity & { dir: string; bundle: Bundle; currentAssets: Readonly<Record<string, number>> };

async function* bundleBytes({ videoId, bundle, currentAssets }: Omit<BundleDownload, "dir">) {
  for (const { name, id } of bundle.parts) {
    if (currentAssets[name] !== id) throw new Error("Dữ liệu nguồn đã đổi kể từ lúc xuất video.");
    const url = await signedAssetUrl(videoId, name);
    if (!url) throw new Error("Không lấy được đường dẫn dữ liệu nguồn.");
    const response = await fetch(url);
    if (!response.ok || !response.body) throw new Error(`Không tải được dữ liệu nguồn (${response.status}).`);
    yield* Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
  }
}

/** Mở dữ liệu chỉ từ các asset đã ghi cùng bản xuất gốc. */
export async function restoreManualInput({ videoId, assetId, dir, bundle, currentAssets }: BundleDownload): Promise<string> {
  const archive = path.join(dir, ARCHIVE_NAME);
  const decipher = createDecipheriv("aes-256-gcm", archiveKey(), Buffer.from(bundle.iv, "hex"));
  decipher.setAAD(archiveIdentity({ videoId, assetId }));
  decipher.setAuthTag(Buffer.from(bundle.tag, "hex"));
  await pipeline(Readable.from(bundleBytes({ videoId, assetId, bundle, currentAssets })), decipher, createWriteStream(archive));
  await run("tar", ["-xf", ARCHIVE_NAME], { cwd: dir });
  await rm(archive, { force: true });
  return path.join(dir, MANIFEST_NAME);
}
