import { RadioClipSource } from "@/lib/enums/RadioClipSource.enum";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { radioClips } from "@/db/schema";
import { RadioImportStatus } from "@/lib/radio-library-types";
import { RadioScene } from "./enums/RadioScene.enum";
import { PIXABAY_CACHE } from "./constants/radio-assets.constant";

/** Chỉ ID số trong manifest được dùng tạo đường dẫn local. */
const libraryManifest = z.object({ clips: z.array(z.object({
  id: z.number().int().positive(), pageURL: z.url(), scene: z.enum(RadioScene), seconds: z.number().positive(),
})) });

/** Trạng thái quản trị có hiệu lực tại thời điểm lập timeline. */
export type RadioClipState = Pick<typeof radioClips.$inferSelect, "id" | "scene" | "disabled" | "status"> & { source?: string };

/** Liên kết file trên runner với bản ghi quản trị của lần dựng. */
type RadioLibraryRequest = {
  /** Thư mục thư viện đã khôi phục. */
  libraryDir?: string;
  /** Trạng thái đang áp dụng, tra theo ID Pixabay. */
  catalog?: ReadonlyMap<number, RadioClipState>;
  /** Thông báo đường lui khi thiếu nguồn cục bộ. */
  log: (message: string) => void;
};

/** Chỉ đọc các cột tham gia quyết định chọn clip khi bắt đầu một bản dựng. */
export async function loadRadioCatalog() {
  const catalog = await db().select({
    id: radioClips.id, source: radioClips.source, scene: radioClips.scene, disabled: radioClips.disabled, status: radioClips.status,
  }).from(radioClips);

  return catalog;
}

/** Các ID đã quản lý chỉ được tìm lại khi là nguồn bổ sung còn bật và đúng bối cảnh. */
export function unavailableSupplementIds(request: Pick<RadioLibraryRequest, "catalog"> & { scene: RadioScene }) {
  const excluded = [];
  for (const clip of request.catalog?.values() ?? []) {
    const eligible = clip.source === RadioClipSource.PixabaySupplement && clip.scene === request.scene &&
      clip.status === RadioImportStatus.Ready && !clip.disabled;
    if (!eligible) {
      excluded.push(clip.id);
    }
  }

  return excluded;
}

/** Chỉ cập nhật metadata Pixabay khi bản ghi vẫn được phép phát trong bối cảnh đã chọn. */
export async function registerRadioSupplement(clip: Pick<typeof radioClips.$inferInsert, "id" | "scene" | "seconds" | "previewUrl" | "posterUrl">) {
  const eligible = and(eq(radioClips.source, RadioClipSource.PixabaySupplement), eq(radioClips.scene, clip.scene),
    eq(radioClips.disabled, false), eq(radioClips.status, RadioImportStatus.Ready));
  const [registered] = await db().insert(radioClips).values({ ...clip, source: RadioClipSource.PixabaySupplement })
    .onConflictDoUpdate({ target: radioClips.id, setWhere: eligible,
      set: { seconds: clip.seconds, previewUrl: clip.previewUrl, posterUrl: clip.posterUrl } })
    .returning({ id: radioClips.id });

  return Boolean(registered);
}

/** File vắng là cache miss. Lỗi quyền đọc hay I/O được chuyển về caller. */
export async function radioFileExists(file: string) {
  try {
    const entry = await stat(file);
    const usable = entry.isFile() && entry.size > 0;

    return usable;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }

    throw error;
  }
}

/** Chỉ ID đã qua kiểm tra trong manifest được phép tạo tên file MP4. */
async function readLibraryManifest({ libraryDir, log }: Required<Pick<RadioLibraryRequest, "libraryDir" | "log">>) {
  const manifestPath = path.join(libraryDir, "manifest.json");
  if (!(await radioFileExists(manifestPath))) {
    log("Thư viện nền thiếu manifest.json.");

    return;
  }

  const raw = await readFile(manifestPath, PIXABAY_CACHE.encoding);
  const document = JSON.parse(raw);
  const { clips } = libraryManifest.parse(document);

  return clips;
}

/** Chỉ dùng các clip có cả bản ghi nguồn và file đã tải. */
export async function loadFixedLibrary({ libraryDir, log, catalog }: RadioLibraryRequest) {
  if (!libraryDir) {
    log("Thiếu RADIO_LIBRARY_DIR, thư viện nền chưa được nạp.");

    return [];
  }

  const clips = await readLibraryManifest({ libraryDir, log });
  if (!clips) {
    return [];
  }

  const available = [];
  for (const clip of clips) {
    const managed = catalog?.get(clip.id);
    const unavailable = catalog && (!managed || managed.disabled || managed.status !== RadioImportStatus.Ready);
    if (unavailable) {
      continue;
    }

    const scene = managed?.scene ?? clip.scene;
    const file = path.join(libraryDir, `${clip.id}.mp4`);
    if (await radioFileExists(file)) {
      available.push({ id: clip.id, scene, file, credit: clip.pageURL });
    }
  }

  if (!available.length) {
    log("Thư viện nền không có clip cục bộ dùng được.");
  }

  return available;
}
