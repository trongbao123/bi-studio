import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, readdir, rename, rm, stat, utimes } from "node:fs/promises";
import path from "node:path";
import { STOCK_LIMITS } from "./constants/radio-assets.constant";

/** Chỉ dọn MP4 đã tải xong. Mỗi bản dựng giữ bản sao riêng đến khi compositor đọc xong. */
async function trimSupplementCache(cacheDir: string) {
  const files = [];
  for (const name of await readdir(cacheDir)) {
    if (!/^\d+\.mp4$/.test(name)) {
      continue;
    }

    const file = path.join(cacheDir, name);
    const entry = await stat(file).catch(error => {
      if (error.code !== "ENOENT") {
        throw error;
      }
    });
    if (entry?.isFile()) {
      files.push({ file, size: entry.size, used: entry.mtimeMs });
    }
  }

  files.sort((left, right) => left.used - right.used);
  let bytes = files.reduce((total, entry) => total + entry.size, 0);
  for (const entry of files) {
    if (bytes <= STOCK_LIMITS.cacheBytes) {
      break;
    }

    await rm(entry.file, { force: true });
    bytes -= entry.size;
  }
}

/** Clip đã tải và thư mục làm việc của bản dựng. */
interface RenderClipFile {
  /** File MP4 trong cache dùng chung. */
  file: string;
  /** Thư mục riêng của bản dựng. */
  renderDir: string;
  /** ID Pixabay để đặt tên asset. */
  id: number;
}

/** Giữ clip cho compositor ngay cả khi lượt dựng khác dọn cache dùng chung. */
export async function pinRadioSupplement(request: RenderClipFile) {
  const renderFile = path.join(request.renderDir, `radio-stock-${request.id}.mp4`);
  const partial = `${renderFile}.${randomUUID()}`;
  try {
    const now = new Date();
    await utimes(request.file, now, now);
    await copyFile(request.file, partial, constants.COPYFILE_FICLONE);
    await rename(partial, renderFile);
  } finally {
    await rm(partial, { force: true });
  }

  await trimSupplementCache(path.dirname(request.file));

  return renderFile;
}
