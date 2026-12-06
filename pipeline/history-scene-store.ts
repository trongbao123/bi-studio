// Hợp đồng "cảnh lịch sử đã dựng": đường dẫn mp4/metadata của một cảnh, đọc/ghi lại kết quả đã dựng, và kiểm
// ngân sách thời gian của một lượt dựng — tách khỏi `history-render.ts` (đã dài) vì phần này phải test được
// không cần ffmpeg/DB thật. `buildHistoryVideo` phụ thuộc MỘT CHIỀU vào module này (§4 design brief).
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { duration } from "./ffmpeg";
import type { RenderedScene } from "./history-scene";

/** 835 cảnh/337,7 phút (run 47528017403) — chừa thời gian cho ghép/phụ đề/nhạc/QC/lưu cache trong trần 300 phút
 * của bước dựng. Rollback về hành vi một lượt: đặt biến môi trường `HISTORY_SCENE_BUDGET_MINUTES` rất lớn. */
export const HISTORY_SCENE_BUDGET_MINUTES = 230;

const MS_PER_MINUTE = 60_000;

/** Ngân sách thời gian (ms) của lượt dựng này — đọc env MỖI LẦN gọi (không chốt lúc nạp module) để test tiêm
 * được ngân sách cực nhỏ mà không cần đợi thật. */
export function historySceneBudgetMs(): number {
  return Number(process.env.HISTORY_SCENE_BUDGET_MINUTES ?? HISTORY_SCENE_BUDGET_MINUTES) * MS_PER_MINUTE;
}

/** File mp4 ngắn hơn ngần này coi như job bị kill giữa chừng (không đủ để chứa một cảnh thật, ~1 giây video). */
const MIN_VALID_SCENE_BYTES = 1024;

/** Đường dẫn mp4 + metadata (`{kind, images}`) của cảnh thứ `index` trong video dựng ở `dir`. */
export type SceneArtifactPaths = { mp4: string; json: string };

/** Thư mục + đường dẫn mp4/json của cảnh thứ `index` (0-based) — đúng quy ước `scene-NNN/scene.mp4` hiện có. */
export function sceneArtifactPaths(dir: string, index: number): SceneArtifactPaths {
  const sceneDir = path.join(dir, `scene-${String(index).padStart(3, "0")}`);
  return { mp4: path.join(sceneDir, "scene.mp4"), json: path.join(sceneDir, "scene.json") };
}

/**
 * Cảnh đã dựng ở lượt trước, còn dùng lại được không: mp4 đủ lớn VÀ `duration()` đọc được (loại mp4 dở dang vì
 * job bị kill giữa chừng — chỉ kiểm kích thước không chặn được file ffmpeg ghi dở, không có moov atom cuối).
 * Metadata `scene.json` thiếu/hỏng (JSON lỗi, thiếu `kind`/`images`) → coi như chưa dựng, KHÔNG ném, để cảnh đó
 * dựng lại — một file hỏng không được quyền giết cả job dựng hàng trăm cảnh khác.
 */
export async function readSceneResult(paths: SceneArtifactPaths): Promise<RenderedScene | null> {
  const mp4Stat = await stat(paths.mp4).catch(() => null);
  if (!mp4Stat || mp4Stat.size < MIN_VALID_SCENE_BYTES) return null;
  const seconds = await duration(paths.mp4).catch(() => NaN);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const raw = await readFile(paths.json, "utf8").catch(() => null);
  if (raw == null) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RenderedScene>;
    if (typeof parsed.kind !== "string" || !Array.isArray(parsed.images)) return null;
    return { kind: parsed.kind as RenderedScene["kind"], images: parsed.images };
  } catch {
    return null;
  }
}

/** Cất lại loại cảnh thật sự dùng + ảnh đã dùng (ghi công) — đọc lại bằng `readSceneResult` ở lượt dựng sau. */
export async function writeSceneResult(paths: SceneArtifactPaths, result: RenderedScene): Promise<void> {
  await writeFile(paths.json, JSON.stringify(result));
}

/** Đã quá ngân sách thời gian của lượt dựng này chưa (thuần, tiêm `now` để test không cần đồng hồ thật). */
export function outOfBudget(startedAt: number, budgetMs: number, now: number = performance.now()): boolean {
  return now - startedAt >= budgetMs;
}
