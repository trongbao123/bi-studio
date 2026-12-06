// Nhớ lại tranh đã tìm/vẽ cho MỘT khoá nội dung (`artCacheKey`, history-art-cache.ts) qua CÁC LƯỢT dựng khác
// nhau (process khác nhau — `memoByKey` chỉ nhớ trong MỘT process) — ghi sidecar JSON cạnh file ảnh trong
// `<dir video>/art/<khoá>/`, đọc lại ở lượt sau để KHÔNG tìm/vẽ lại VÀ KHÔNG ghi đè file ảnh cũ mà cảnh khác
// (đã dựng ở lượt trước, cùng khoá) đang trỏ tới. Review vòng 1 HISTORY-FEWER-IMAGES AC-1: lượt multipass hết
// ngân sách giữa nhóm các phần cùng khoá (rất hay xảy ra vì mỗi khoá giờ gộp nhiều phần liền nhau) → lượt sau
// gọi lại findArt/drawArt cho khoá đó, vẽ/tìm ảnh MỚI đè lên file cũ — ảnh đổi giữa chừng trong cùng một cảnh,
// scene.json cũ hết khớp file. Tách khỏi `history-render.ts` vì đây là phần đọc/ghi đĩa, cùng vai với
// `history-scene-store.ts` (test được bằng thư mục tmp, không cần ffmpeg/Commons/Codex thật).
//
// Review vòng 2: MỖI NGUỒN một sidecar riêng (`art-found.json`/`art-drawn.json`), KHÔNG dùng chung một
// `art.json` — Commons lỗi tạm thời (findArt ném) không ghi sidecar "found", nhưng drawArt (AI vẽ thay) vẫn
// ghi sidecar "drawn". Nếu hai nguồn dùng CHUNG một sidecar, cảnh/lượt SAU cùng khoá gọi `findArt` sẽ đọc
// TRÚNG ảnh AI đã ghi (do `drawArt` cất) và trả về NHƯ THỂ Commons tìm được (không ném) → mất cờ
// `transientFailure`, cảnh bị cất VĨNH VIỄN với ảnh AI, Commons không bao giờ được thử lại nữa — phá hợp đồng
// HISTORY-MULTIPASS (round 3, lớp lỗi video #10000).
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ArtImage } from "./scene-art";

/** Nguồn sinh ra tranh — mỗi nguồn một sidecar riêng, đọc/ghi độc lập (xem đầu file). */
export type ArtCacheSource = "found" | "drawn";

const SIDECAR_FILE: Record<ArtCacheSource, string> = { found: "art-found.json", drawn: "art-drawn.json" };

/** Hình dạng sidecar ghi xuống đĩa cho MỘT khoá nội dung tranh + MỘT nguồn — `images` rỗng là kết quả HỢP LỆ (Commons tra xong, thật không có). */
type ArtCacheSidecar = { images: ArtImage[] };

/** Có đủ field hợp lệ để là `ArtImage` không — dữ liệu từ đĩa, không được tin mù (cùng nguyên tắc `history-scene-store.ts`). */
function isArtImage(value: unknown): value is ArtImage {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.file === "string" && typeof v.title === "string" && typeof v.url === "string"
    && typeof v.license === "string" && typeof v.artist === "string" && typeof v.synthetic === "boolean"
    && (v.model === undefined || typeof v.model === "string");
}

function isArtCacheSidecar(value: unknown): value is ArtCacheSidecar {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return Array.isArray(v.images) && v.images.every(isArtImage);
}

/** Đường dẫn sidecar của một khoá + một nguồn, trong chính thư mục ảnh (`<dir video>/art/<khoá>/`) của khoá đó. */
function sidecarPath(artDir: string, source: ArtCacheSource): string {
  return path.join(artDir, SIDECAR_FILE[source]);
}

/**
 * Tranh đã tìm/vẽ ở LƯỢT TRƯỚC cho khoá + nguồn này (thư mục `artDir`), đọc lại được không: sidecar hợp lệ VÀ
 * mọi file ảnh nó trỏ tới còn tồn tại trên đĩa (file bị dọn/hỏng thì coi như chưa có, tìm/vẽ lại thật — không
 * ghi công một ảnh không còn tồn tại, cùng nguyên tắc `readSceneResult`, history-scene-store.ts). JSON thiếu/
 * hỏng → `null`, KHÔNG ném (một sidecar hỏng không được quyền giết lượt dựng). CHỈ đọc sidecar của ĐÚNG
 * `source` được truyền — `findArtCache`/`drawArtCache` không bao giờ lẫn kết quả của nhau (xem đầu file).
 */
export async function readArtCache(artDir: string, source: ArtCacheSource): Promise<ArtImage[] | null> {
  const raw = await readFile(sidecarPath(artDir, source), "utf8").catch(() => null);
  if (raw == null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isArtCacheSidecar(parsed)) return null;
  for (const image of parsed.images) if (!(await stat(image.file).then(() => true, () => false))) return null;
  return parsed.images;
}

/**
 * Cất lại tranh đã tìm/vẽ cho khoá + nguồn này — đọc lại bằng `readArtCache` (CÙNG `source`) ở lượt dựng SAU
 * (process khác). Bên gọi (`realRenderers`, history-render.ts) chỉ gọi hàm này SAU KHI tìm/vẽ xong THẬT
 * (không lỗi) — lỗi tạm thời (Commons/AI sập) ném trước khi tới đây nên sidecar không bị ghi, lượt sau vẫn
 * tìm/vẽ lại thật.
 */
export async function writeArtCache(artDir: string, source: ArtCacheSource, images: ArtImage[]): Promise<void> {
  const sidecar: ArtCacheSidecar = { images };
  await writeFile(sidecarPath(artDir, source), JSON.stringify(sidecar));
}
