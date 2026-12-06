// Hợp đồng "cảnh lịch sử đã dựng": đường dẫn mp4/metadata của một cảnh, đọc/ghi lại kết quả đã dựng, vân tay
// nhận diện cảnh (C2 review round 1), và kiểm ngân sách thời gian của một lượt dựng — tách khỏi
// `history-render.ts` (đã dài) vì phần này phải test được không cần ffmpeg/DB thật. `buildHistoryVideo` phụ
// thuộc MỘT CHIỀU vào module này (§4 design brief).
import { readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { QuotaExhaustedError } from "@/lib/ai";
import { duration } from "./ffmpeg";
import type { RenderedScene } from "./history-scene";
import type { ArtImage } from "./scene-art";
import type { Shot } from "@/lib/story/storyboard";

/**
 * Hết ngân sách thời gian dựng cảnh của MỘT lượt job (AC-1 HISTORY-MULTIPASS) — còn cảnh chưa dựng, lượt kế
 * tiếp khôi phục `.render` từ cache và dựng tiếp. KHÔNG phải lỗi: là `QuotaExhaustedError` để tái dùng toàn bộ
 * đường exit-0 + `queued` đã có trong repo (render.ts, images.ts), nhưng tách SUBCLASS riêng để `historyAuto`
 * phân biệt được với "hết lượt AI free" thật (đẩy lượt kế NGAY — không chờ daily — thay vì báo "hết quota AI").
 * `builtThisPass` (I1 review round 2) đếm RIÊNG cảnh MỚI dựng trong lượt này — KHÔNG tính cảnh lấy từ cache
 * (`done` gồm cả hai). `historyAuto` chỉ đẩy lượt kế khi `builtThisPass >= 1`: lượt dựng 0 cảnh mới (vd mọi
 * cảnh còn lại đều hỏng cùng một lý do) mà vẫn tự đẩy lượt kế sẽ lặp vô hạn job 4,5 giờ, không bao giờ tiến.
 */
export class HistoryScenesPendingError extends QuotaExhaustedError {
  constructor(readonly done: number, readonly total: number, readonly builtThisPass: number) {
    super(`⏱ Lượt này dựng ${done}/${total} cảnh, còn ${total - done} cảnh — đẩy lượt kế tiếp.`);
  }
}

/** 835 cảnh/337,7 phút (run 47528017403) — chừa thời gian cho ghép/phụ đề/nhạc/QC/lưu cache trong trần 300 phút
 * của bước dựng. Rollback về hành vi một lượt: đặt biến môi trường `HISTORY_SCENE_BUDGET_MINUTES` rất lớn. */
export const HISTORY_SCENE_BUDGET_MINUTES = 230;
/** Ngân sách thấp hơn ngần này gần như chắc không kịp dựng một cảnh nào — coi như cấu hình rác, dùng mặc định. */
const MIN_BUDGET_MINUTES = 30;
/** Trần job render.yml hiện tại (300 phút, `timeout-minutes`) chừa chỗ ghép/phụ đề/QC/lưu cache sau khi dựng
 * cảnh xong — ngân sách không được chạm tới trần đó (review round 3: 300 = đúng trần thì bước dựng bị kill
 * giữa ghép, video kẹt `rendering`). */
const MAX_BUDGET_MINUTES = 260;

const MS_PER_MINUTE = 60_000;

/** Mốc nạp module này — xảy ra rất sớm trong tiến trình `render.ts` (ngay lúc import, trước TTS/đạo diễn/ghép/
 * QC đều tốn thời gian). Ngân sách đo từ đây (I4 review round 1), KHÔNG đo từ lúc vào vòng dựng cảnh — nếu
 * không, thời gian TTS + đạo diễn + ghép + QC nằm NGOÀI ngân sách và job vẫn có thể vượt trần 300 phút dù
 * `renderAllScenes` tự thấy "còn ngân sách". */
const PROCESS_STARTED_AT = performance.now();

/** Input của `outOfBudget` — gộp 1 object (không phải 2 số trần liền nhau dễ đảo tham số). */
export type BudgetCheck = { startedAt: number; budgetMs: number; now?: number };

/** Đã quá ngân sách thời gian của lượt dựng này chưa; `now` tiêm được để test không cần đợi thật. */
export function outOfBudget({ startedAt, budgetMs, now = performance.now() }: BudgetCheck): boolean {
  return now - startedAt >= budgetMs;
}

/** Số phút ngân sách đã khai báo qua biến môi trường, đã gác chắn (`Number.isFinite` + kẹp [30, 300]) — rỗng,
 * không phải số, ≤ 0, hay NaN đều coi là CHƯA cấu hình hợp lệ và dùng mặc định `HISTORY_SCENE_BUDGET_MINUTES`,
 * KHÔNG ép lên 30 (một giá trị rác không nên lặng lẽ biến thành "30 phút" — dễ hiểu lầm đã cấu hình đúng). */
function configuredBudgetMinutes(raw: string | undefined): number {
  const minutes = Number(raw);
  if (!raw?.trim() || !Number.isFinite(minutes) || minutes <= 0) return HISTORY_SCENE_BUDGET_MINUTES;
  return Math.min(MAX_BUDGET_MINUTES, Math.max(MIN_BUDGET_MINUTES, minutes));
}

/** Ngân sách thời gian (ms) của lượt dựng này — đọc env MỖI LẦN gọi (không chốt lúc nạp module) để test tiêm
 * được ngân sách khác nhau mà không cần đợi thật. */
export function historySceneBudgetMs(): number {
  return configuredBudgetMinutes(process.env.HISTORY_SCENE_BUDGET_MINUTES) * MS_PER_MINUTE;
}

/** Mốc bắt đầu tính ngân sách (I4) — process vừa nạp module này, gần đúng "bắt đầu tiến trình". */
export function historySceneBudgetStartedAt(): number {
  return PROCESS_STARTED_AT;
}

/** File mp4 ngắn hơn ngần này coi như job bị kill giữa chừng (không đủ để chứa một cảnh thật, ~1 giây video). */
const MIN_VALID_SCENE_BYTES = 1024;

/** Đường dẫn mp4 + metadata (`{shotFingerprint, kind, images}`) của cảnh thứ `index` trong video dựng ở `dir`. */
export type SceneArtifactPaths = { mp4: string; json: string };

/** Thư mục + đường dẫn mp4/json của cảnh thứ `index` (0-based) — đúng quy ước `scene-NNN/scene.mp4` hiện có. */
export function sceneArtifactPaths(dir: string, index: number): SceneArtifactPaths {
  const sceneDir = path.join(dir, `scene-${String(index).padStart(3, "0")}`);
  return { mp4: path.join(sceneDir, "scene.mp4"), json: path.join(sceneDir, "scene.json") };
}

/** Làm tròn 2 số lẻ — giây của `Shot` là số thực đo từ cue, so sánh bằng tuyệt đối dễ lệch bit cuối. */
const ROUND_2_DECIMALS = 100;
const round2 = (n: number) => Math.round(n * ROUND_2_DECIMALS) / ROUND_2_DECIMALS;

/**
 * "Cảnh này là cảnh nào" của đạo diễn — ghi kèm `scene.json` để lượt sau CHỈ dùng lại khi khớp cả 5 trường
 * (C2 review round 1). Giọng đọc đổi bộ máy (VieNeu ↔ ivoi/Gemini, có/không align) → cues khác →
 * `scenesToShots` ra shot khác (có thể lệch cả SỐ cảnh); chủ kênh "Trả lại" cũng sinh storyboard mới — cả hai
 * ca đó KHÔNG được dùng mp4 cũ cho shot mới (lệch giọng, bản sửa vô tác dụng). Lệch bất kỳ trường nào → dựng lại.
 */
export type SceneFingerprint = { kind: Shot["kind"]; from: number; to: number; start: number; end: number };

/** Vân tay của shot thật sự giao cho cảnh thứ `index` dựng — lấy trực tiếp từ `Shot`, không tính lại gì. */
export function sceneFingerprint(shot: Shot): SceneFingerprint {
  return { kind: shot.kind, from: shot.from, to: shot.to, start: round2(shot.start), end: round2(shot.end) };
}

const sameFingerprint = (a: SceneFingerprint, b: SceneFingerprint) =>
  a.kind === b.kind && a.from === b.from && a.to === b.to && a.start === b.start && a.end === b.end;

/** Có đủ field hợp lệ để là `SceneFingerprint` không — dữ liệu từ đĩa, không được tin mù. */
function isSceneFingerprint(value: unknown): value is SceneFingerprint {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.kind === "string" && Number.isFinite(v.from) && Number.isFinite(v.to)
    && Number.isFinite(v.start) && Number.isFinite(v.end);
}

const SHOT_KINDS: ReadonlySet<Shot["kind"]> = new Set(["map", "terrain", "card", "art"]);

/** Có đủ field hợp lệ để là `ArtImage` không — dữ liệu từ đĩa, không được tin mù (vd ghi công giấy phép sai kiểu). */
function isArtImage(value: unknown): value is ArtImage {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.file === "string" && typeof v.title === "string" && typeof v.url === "string"
    && typeof v.license === "string" && typeof v.artist === "string" && typeof v.synthetic === "boolean"
    && (v.model === undefined || typeof v.model === "string");
}

/** Hình dạng `scene.json` ghi xuống đĩa — `transientFailure` KHÔNG được cất (chỉ cất khi đã là false, xem `writeSceneResult`). */
type StoredScene = { shotFingerprint: SceneFingerprint; kind: RenderedScene["kind"]; images: ArtImage[] };

function isStoredScene(value: unknown): value is StoredScene {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return isSceneFingerprint(v.shotFingerprint) && typeof v.kind === "string" && SHOT_KINDS.has(v.kind as Shot["kind"])
    && Array.isArray(v.images) && v.images.every(isArtImage);
}

/**
 * Cảnh đã dựng ở lượt trước, còn dùng lại được không: mp4 đủ lớn VÀ `duration()` đọc được (loại mp4 dở dang vì
 * job bị kill giữa chừng — chỉ kiểm kích thước không chặn được file ffmpeg ghi dở, không có moov atom cuối),
 * VÀ vân tay cất trong `scene.json` KHỚP ĐÚNG `fingerprint` của shot hiện tại (C2 — giọng đọc đổi bộ máy hoặc
 * chủ kênh "Trả lại" sinh storyboard mới thì shot thứ `index` không còn là cảnh cũ nữa). Metadata thiếu/hỏng
 * (JSON lỗi, thiếu field, sai kiểu) → coi như chưa dựng, KHÔNG ném, để cảnh đó dựng lại — một file hỏng không
 * được quyền giết cả job dựng hàng trăm cảnh khác.
 */
export async function readSceneResult(paths: SceneArtifactPaths, fingerprint: SceneFingerprint): Promise<RenderedScene | null> {
  const mp4Stat = await stat(paths.mp4).catch(() => null);
  if (!mp4Stat || mp4Stat.size < MIN_VALID_SCENE_BYTES) return null;
  const seconds = await duration(paths.mp4).catch(() => NaN);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const raw = await readFile(paths.json, "utf8").catch(() => null);
  if (raw == null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isStoredScene(parsed) || !sameFingerprint(parsed.shotFingerprint, fingerprint)) return null;
  // Ảnh ghi công (`images[].file`) nằm trong `<dir video>/art/<khoá>/` — nhiều cảnh cùng nội dung tranh dùng
  // CHUNG một file (xem `history-art-cache.ts`, HISTORY-FEWER-IMAGES AC-1) — chỉ xoá riêng lẻ hiếm khi xảy
  // ra, nhưng thiếu file thì metadata không còn đúng sự thật, coi như cache hỏng (dựng lại cảnh) thay vì ghi
  // công một file không còn tồn tại (MINOR review round 2).
  for (const image of parsed.images) if (!(await stat(image.file).then(() => true, () => false))) return null;
  return { kind: parsed.kind, images: parsed.images, transientFailure: false };
}

/**
 * Cất lại vân tay shot + loại cảnh thật sự dùng + ảnh đã dùng (ghi công) — đọc lại bằng `readSceneResult` ở
 * lượt dựng sau. Bên gọi (`renderAllScenes`) CHỈ gọi hàm này khi cảnh KHÔNG lùi cấp vì lý do tạm thời (C2):
 * AI/mạng hỏng tạm thời không được cất, cất vào đây thì mặc định là lùi cấp ĐÚNG nghiệp vụ.
 */
export async function writeSceneResult(paths: SceneArtifactPaths, fingerprint: SceneFingerprint, result: RenderedScene): Promise<void> {
  const stored: StoredScene = { shotFingerprint: fingerprint, kind: result.kind, images: result.images };
  await writeFile(paths.json, JSON.stringify(stored));
}
