// Film Editor (spec §7.1): sinh bản dựng (EDL) theo cửa sổ ~10 phút rồi ghép lại — video dài không đọc hết
// một lượt. AI chỉ quyết camera/chuyển cảnh/grade/nhạc/SFX; code (renderer) thực thi EDL sau. File gọi AI
// (I/O qua `TextProvider`) — không phải policy/util thuần, nên được `await`/nhận provider qua tham số.
import { isDeepStrictEqual } from "node:util";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { TextProvider } from "@/lib/ai/types";
import type { ChannelId } from "@/lib/crew/channel-style";
import { clampEdl, defaultEdl, edlSchema, EDL_VERSION, type DirectorShot, type Edl } from "@/lib/crew/edl";
import { isPlainObject } from "@/lib/crew/edl-clamp";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import {
  filmEditorColdOpenPrompt,
  filmEditorFinalSchema,
  filmEditorFragmentSchema,
  filmEditorPatchPrompt,
  filmEditorPatchSchema,
  filmEditorWindowPrompt,
} from "@/lib/crew/prompts/film-editor";
import type { QcIssue } from "@/lib/crew/qc-types";
import { routesForWindow } from "@/lib/crew/window-routes";
import type { CrewJobHandle } from "../crew";
import type { Cue } from "../text";

/** Cửa sổ Film Editor làm việc ~10 phút/lượt (spec §7.1) — video dài đọc theo từng khúc này rồi ghép lại. */
export const FILM_EDITOR_WINDOW_SECONDS = 600;
/** Mỗi cửa sổ lấy thêm 30 giây trước/sau làm ngữ cảnh (chỉ đọc, không trả lại) để AI không cắt cụt mạch phim. */
export const FILM_EDITOR_CONTEXT_SECONDS = 30;

/** Một cửa sổ dựng: `shotIds` là CHÍNH XÁC các shot thuộc cửa sổ này (không trùng, không thiếu giữa các cửa sổ). */
export type FilmEditorWindow = { from: number; to: number; shotIds: string[] };

/**
 * Chia shot của đạo diễn thành các cửa sổ ~`windowSeconds` giây: một cửa sổ đóng ngay khi shot đang xét
 * đẩy độ dài cửa sổ vượt `windowSeconds`, shot đó thuộc cửa sổ vừa đóng (không cắt giữa một shot). Shot còn
 * lại ở cuối ngắn hơn `context` giây thì nhập vào cửa sổ trước (tránh một cửa sổ cuối chỉ vài giây, không
 * đủ ngữ cảnh cho AI); dài hơn thì thành cửa sổ riêng, kết thúc đúng mốc shot cuối cùng.
 */
export function editWindows(shots: DirectorShot[], windowSeconds: number = FILM_EDITOR_WINDOW_SECONDS, context: number = FILM_EDITOR_CONTEXT_SECONDS): FilmEditorWindow[] {
  const windows: FilmEditorWindow[] = [];
  let windowStart = 0;
  let shotIds: string[] = [];
  for (const shot of shots) {
    shotIds.push(shot.id);
    if (shot.end - windowStart >= windowSeconds) {
      windows.push({ from: windowStart, to: shot.end, shotIds });
      windowStart = shot.end;
      shotIds = [];
    }
  }
  if (shotIds.length === 0) return windows;

  const lastShotEnd = shots[shots.length - 1].end;
  const lastWindow = windows[windows.length - 1];
  if (lastWindow && lastShotEnd - windowStart < context) {
    lastWindow.to = lastShotEnd;
    lastWindow.shotIds.push(...shotIds);
  } else {
    windows.push({ from: windowStart, to: lastShotEnd, shotIds });
  }
  return windows;
}

function shotsOverlapping(shots: DirectorShot[], from: number, to: number): DirectorShot[] {
  return shots.filter((shot) => shot.end > from && shot.start < to);
}

/** Shot lân cận một cửa sổ (±`context` giây), KHÔNG thuộc cửa sổ đó — chỉ cho AI đọc để biết mạch phim. */
function contextShotsFor(window: FilmEditorWindow, shots: DirectorShot[], context: number): DirectorShot[] {
  const windowIds = new Set(window.shotIds);
  return shotsOverlapping(shots, window.from - context, window.to + context).filter((shot) => !windowIds.has(shot.id));
}

function cuesOverlapping(cues: Cue[], from: number, to: number): Cue[] {
  return cues.filter((cue) => cue.end > from && cue.start < to);
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Số đọc được từ field AI trả (schema fragment lỏng, field có thể thiếu/kiểu sai) — không phải số thì coi như không có mốc, loại khỏi cửa sổ. */
function numberField(value: unknown): number | undefined {
  return typeof value === "number" && !Number.isNaN(value) ? value : undefined;
}

/**
 * Nhạc/SFX cửa sổ AI trả PHẢI nằm trong biên `[window.from, window.to)` — cửa sổ khác dựng phần ngoài biên
 * đó. Đoạn nhạc lố biên thì cắt về biên (giữ phần trong cửa sổ); SFX không có mốc `at` trong biên thì bỏ
 * (clampSfx sẽ không nhận được mốc hợp lệ cho sự kiện đó dù sao).
 */
function clipMusicToWindow(music: unknown[], window: FilmEditorWindow): unknown[] {
  return music
    .filter((item) => isPlainObject(item))
    .map((item) => item as Record<string, unknown>)
    .filter((item) => {
      const to = numberField(item.to) ?? window.to;
      const from = numberField(item.from) ?? window.from;
      return to > window.from && from < window.to;
    })
    .map((item) => ({
      ...item,
      from: Math.max(numberField(item.from) ?? window.from, window.from),
      to: Math.min(numberField(item.to) ?? window.to, window.to),
    }));
}

function clipSfxToWindow(sfx: unknown[], window: FilmEditorWindow): unknown[] {
  return sfx.filter((item) => {
    if (!isPlainObject(item)) return false;
    const at = numberField(item.at);
    return at !== undefined && at >= window.from && at < window.to;
  });
}

/** Đầu vào `runFilmEditor` — `recorder` để nơi gọi (Post Supervisor, các task sau) đóng lượt `crew_jobs`, không dùng trong hàm này. */
export type RunFilmEditorInput = {
  shots: DirectorShot[];
  cues: Cue[];
  channel: ChannelId;
  seconds: number;
  lessons: string;
  provider: TextProvider;
  recorder?: CrewJobHandle;
};

/** `aiWindows`: số cửa sổ AI THỰC SỰ trả được (không lỗi, không bị bỏ qua vì hết quota) — 0 = toàn bộ EDL
 * là dựng mặc định (không AI); bên gọi (`pipeline/render.ts`) dựa vào đây để KHÔNG lưu cache EDL fallback
 * làm "kết quả cuối" (nếu không, lần chạy lại sẽ không gọi AI lại dù lần trước chỉ lỗi tạm thời). */
export type RunFilmEditorResult = { edl: Edl; fixes: string[]; model?: string; aiWindows: number };

type WindowResult = { shots: unknown[]; music: unknown[]; sfx: unknown[]; fixNote?: string; quotaExhausted?: boolean };

/** Shot/nhạc/sfx mặc định (không AI) cho ĐÚNG phần của một cửa sổ — dùng khi AI lỗi hoặc bị bỏ qua (đã hết quota). */
function defaultsForWindow(window: FilmEditorWindow, fallback: Edl): Pick<WindowResult, "shots" | "music" | "sfx"> {
  const windowIds = new Set(window.shotIds);
  return {
    shots: fallback.shots.filter((shot) => windowIds.has(shot.shotId)),
    music: fallback.music.filter((segment) => segment.from < window.to && segment.to > window.from),
    sfx: fallback.sfx.filter((event) => event.at >= window.from && event.at < window.to),
  };
}

/** Một cửa sổ AI gọi thành công/lỗi → luôn trả về shot/nhạc/sfx thô cho ĐÚNG shot của cửa sổ đó, để ghép chung vào `clampEdl`. */
async function runWindow(
  window: FilmEditorWindow,
  input: Pick<RunFilmEditorInput, "channel" | "lessons" | "provider">,
  shots: DirectorShot[],
  cues: Cue[],
  fallback: Edl,
  routes: ReturnType<typeof crewRoutes>,
  isOpening: boolean,
): Promise<WindowResult> {
  const windowIds = new Set(window.shotIds);
  const windowShots = shots.filter((shot) => windowIds.has(shot.id));
  const contextShots = contextShotsFor(window, shots, FILM_EDITOR_CONTEXT_SECONDS);
  const windowCues = cuesOverlapping(cues, window.from - FILM_EDITOR_CONTEXT_SECONDS, window.to + FILM_EDITOR_CONTEXT_SECONDS);
  try {
    const fragment = await input.provider.generateJson({
      ...filmEditorWindowPrompt({ channel: input.channel, lessons: input.lessons, cues: windowCues, from: window.from, to: window.to, windowShots, contextShots }),
      schema: filmEditorFragmentSchema,
      // Cửa sổ đầu giữ Opus; các cửa sổ sau dùng Sonnet (tiết kiệm lượt Opus, xem routesForWindow).
      routes: routesForWindow(routes, isOpening),
      role: "film-editor",
      tier: "quality",
    });
    const fallbackById = new Map(fallback.shots.map((shot) => [shot.shotId, shot]));
    const repaired = repairWindowShots(fragment.shots, windowIds, fallbackById);
    const missingIds = window.shotIds.filter((id) => !repaired.decidedIds.has(id));
    if (repaired.invalidFields.length) console.warn(`  ⚠ Film Editor cửa sổ ${window.from}-${window.to}s: ${repaired.invalidFields.length} trường sai schema → lấy mặc định (vd ${repaired.invalidFields.slice(0, 3).join("; ")})`);
    // Thiếu cả cửa sổ = AI không làm được gì → coi như lỗi (đếm vào fixes); thiếu một phần → điền mặc định, vẫn tính là AI đã dựng.
    const fixNote = repaired.decidedIds.size === 0
      ? `Film Editor không trả quyết định dùng được nào ở cửa sổ ${window.from}-${window.to}s, dùng dựng mặc định`
      : undefined;
    if (missingIds.length && repaired.decidedIds.size) console.warn(`  ⚠ Film Editor cửa sổ ${window.from}-${window.to}s thiếu ${missingIds.length}/${window.shotIds.length} cảnh → dựng mặc định cho các cảnh đó`);
    return {
      shots: [...repaired.shots, ...missingIds.map((id) => fallbackById.get(id)).filter((shot) => shot !== undefined)],
      fixNote,
      music: clipMusicToWindow(fragment.music, window),
      sfx: clipSfxToWindow(fragment.sfx, window),
    };
  } catch (e) {
    return {
      ...defaultsForWindow(window, fallback),
      fixNote: `Film Editor lỗi ở cửa sổ ${window.from}-${window.to}s, dùng dựng mặc định cho các shot đó: ${errorMessage(e)}`,
      quotaExhausted: e instanceof QuotaExhaustedError,
    };
  }
}

/**
 * Sinh EDL cho cả video: chia shot của đạo diễn thành các cửa sổ ~10 phút (spec §7.1), mỗi cửa sổ một lượt
 * AI riêng, rồi xin mở đầu trailer + ghi chú ở một lượt cuối (đọc tóm tắt toàn video, chỉ kênh lịch sử — kênh
 * chuyện đời không có mở đầu trailer nên bỏ lượt này). Cửa sổ nào AI lỗi → dùng `defaultEdl` cho đúng shot
 * của cửa sổ đó, ghi vào `fixes`, KHÔNG ném lỗi. Hết quota ở một cửa sổ (`QuotaExhaustedError`) → các cửa sổ
 * CÒN LẠI không gọi AI nữa (chắc cũng hết), dùng dựng mặc định luôn — tránh gọi AI vô ích khi biết sẽ lỗi.
 */
export async function runFilmEditor(o: RunFilmEditorInput): Promise<RunFilmEditorResult> {
  const { shots, cues, channel, seconds, lessons, provider } = o;
  // Cấu hình routing (ghi đè AI theo vai) đọc từ DB — lỗi hạ tầng (mất kết nối…) không được làm `runFilmEditor`
  // ném vì lý do không liên quan AI/quota; rơi về {} thì `crewRoutes` tự lấy mặc định của sổ nhân sự.
  const routes = crewRoutes("film-editor", await loadCrewOverrides().catch(() => ({})));
  const windows = editWindows(shots);
  const fallback = defaultEdl(shots, channel);

  const fixes: string[] = [];
  const rawShots: unknown[] = [];
  const rawMusic: unknown[] = [];
  const rawSfx: unknown[] = [];
  let quotaExhausted = false;
  // Cửa sổ KHÔNG có `fixNote` = AI trả được bình thường (fixNote chỉ gắn khi lỗi/bỏ qua quota) — đếm để
  // bên gọi biết EDL này có phải "toàn bộ dựng mặc định" không (xem TSDoc `RunFilmEditorResult.aiWindows`).
  let aiWindows = 0;
  for (const [windowIndex, window] of windows.entries()) {
    const windowOutcome: WindowResult = quotaExhausted
      ? {
          ...defaultsForWindow(window, fallback),
          fixNote: `Film Editor bỏ qua AI ở cửa sổ ${window.from}-${window.to}s (đã hết quota ở cửa sổ trước), dùng dựng mặc định`,
        }
      : await runWindow(window, { channel, lessons, provider }, shots, cues, fallback, routes, windowIndex === 0);
    rawShots.push(...windowOutcome.shots);
    rawMusic.push(...windowOutcome.music);
    rawSfx.push(...windowOutcome.sfx);
    if (windowOutcome.fixNote) fixes.push(windowOutcome.fixNote);
    else aiWindows++;
    if (windowOutcome.quotaExhausted) quotaExhausted = true;
  }

  let coldOpen: Edl["coldOpen"] = fallback.coldOpen;
  let notes = fallback.notes;
  const needColdOpenCall = shots.length > 0 && channel === "lich-su";
  if (needColdOpenCall) {
    try {
      const final = await provider.generateJson({
        ...filmEditorColdOpenPrompt({ channel, lessons, shots, cues }),
        schema: filmEditorFinalSchema,
        routes,
        role: "film-editor",
        tier: "quality",
      });
      coldOpen = final.coldOpen;
      notes = final.notes;
    } catch (e) {
      fixes.push(`Film Editor lỗi khi chọn mở đầu/ghi chú, dùng mặc định: ${errorMessage(e)}`);
    }
  }

  const raw = { version: EDL_VERSION, shots: rawShots, music: rawMusic, sfx: rawSfx, coldOpen, notes };
  const { edl, fixes: clampFixes } = clampEdl(raw, shots, channel, seconds);
  return { edl, fixes: [...fixes, ...clampFixes], model: provider.lastModel, aiWindows };
}

/**
 * EDL bàn giao cho renderer. Spec §7.1: EDL hỏng/thiếu KHÔNG được chặn video — cửa sổ AI không làm được dùng dựng
 * mặc định (hành vi trước đoàn phim), chỉ cảnh báo. `complete` = mọi cửa sổ đều do AI dựng (để bên gọi quyết có lưu cache).
 */
export async function prepareRenderEdit(input: RunFilmEditorInput): Promise<RunFilmEditorResult & { complete: boolean }> {
  const edited = await runFilmEditor(input);
  const requiredWindows = editWindows(input.shots).length;
  const complete = requiredWindows > 0 && edited.aiWindows === requiredWindows;
  if (!complete) console.warn(`  ⚠ Film Editor dựng được ${edited.aiWindows}/${requiredWindows} cửa sổ — phần còn lại dùng dựng mặc định. ${edited.fixes.slice(0, 3).join(" ").slice(0, 600)}`);
  return { ...edited, complete };
}

/** Kết quả sửa shot AI trả về: field nào sai schema thì lấy của shot mặc định cùng id, thay vì bỏ cả shot. */
type RepairedShots = { shots: unknown[]; decidedIds: Set<string>; invalidFields: string[] };

/**
 * Ghép từng shot AI lên shot mặc định cùng `shotId` theo TỪNG trường (emotion, pace, camera, transitionIn, grade,
 * emphasis): trường hợp lệ giữ của AI, trường thiếu/sai lấy mặc định. Shot ngoài cửa sổ, trùng id hoặc không có
 * trường hợp lệ nào thì bỏ. Trước đây một trường sai làm mất cả shot → cả 6 cửa sổ "thiếu quyết định" (run 47497063360).
 */
function repairWindowShots(aiShots: unknown[], windowIds: Set<string>, fallbackById: Map<string, Edl["shots"][number]>): RepairedShots {
  const fields = edlSchema.shape.shots.element.shape;
  const shots: unknown[] = [];
  const decidedIds = new Set<string>();
  const invalidFields: string[] = [];
  for (const raw of aiShots) {
    if (!isPlainObject(raw) || typeof raw.shotId !== "string" || !windowIds.has(raw.shotId) || decidedIds.has(raw.shotId)) continue;
    const base = fallbackById.get(raw.shotId);
    if (!base) continue;
    const merged: Record<string, unknown> = { ...base };
    let kept = 0;
    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      if (key === "shotId" || !(key in raw)) continue;
      if (fields[key].safeParse(raw[key]).success) {
        merged[key] = raw[key];
        kept++;
      } else invalidFields.push(`${raw.shotId}.${key}`);
    }
    if (kept === 0) continue;
    decidedIds.add(raw.shotId);
    shots.push(merged);
  }
  return { shots, decidedIds, invalidFields };
}

/** Shot bị sửa: theo `issue.shotIds` nếu AI QC định vị được; không có thì suy từ shot đạo diễn chạm khoảng [at, until). */
function shotIdsFromIssues(issues: QcIssue[], shots: DirectorShot[]): Set<string> {
  const ids = new Set<string>();
  for (const issue of issues) {
    if (issue.shotIds?.length) {
      for (const id of issue.shotIds) ids.add(id);
      continue;
    }
    for (const shot of shotsOverlapping(shots, issue.at, issue.until)) ids.add(shot.id);
  }
  return ids;
}

export type PatchEdlInput = {
  edl: Edl;
  issues: QcIssue[];
  shots: DirectorShot[];
  cues: Cue[];
  channel: ChannelId;
  seconds: number;
  lessons: string;
  provider: TextProvider;
};

/** `failed: true` khi AI không trả được bản sửa (lỗi/quota) — EDL vẫn trả về (giữ bản cũ cho các shot bị nêu), nơi gọi (vòng sửa, Task 11) tự quyết thử lại hay dừng. */
export type PatchEdlResult = { edl: Edl; failed: boolean };

/**
 * Vòng sửa EDL theo lỗi QC (spec §8.3): chỉ xin AI sửa các shot bị nêu lỗi, gộp vào EDL cũ rồi kẹp lại
 * TOÀN BỘ EDL bằng `clampEdl` (không chỉ các shot sửa) — biên như "tối đa N chuyển cảnh không-cut/phút" tính
 * trên cả video, sửa một shot có thể đẩy một phút đã đủ ngưỡng vượt biên, phải kẹp lại từ đầu mới đúng. AI
 * lỗi → GIỮ EDL CŨ cho các shot bị nêu (KHÔNG đổi sang `defaultEdl`, tránh bỏ phần đã qua nghiệm thu trước
 * đó) và trả `failed: true` cho nơi gọi.
 */
export async function patchEdl(o: PatchEdlInput): Promise<PatchEdlResult> {
  const { edl, issues, shots, cues, channel, seconds, lessons, provider } = o;
  const affectedIds = shotIdsFromIssues(issues, shots);
  if (affectedIds.size === 0) return { edl, failed: false };

  const affectedShots = shots.filter((shot) => affectedIds.has(shot.id));
  if (affectedShots.length !== affectedIds.size) return { edl, failed: true };
  const oldShotById = new Map(edl.shots.map((shot) => [shot.shotId, shot]));
  const from = Math.min(...affectedShots.map((shot) => shot.start)) - FILM_EDITOR_CONTEXT_SECONDS;
  const to = Math.max(...affectedShots.map((shot) => shot.end)) + FILM_EDITOR_CONTEXT_SECONDS;
  const patchCues = cuesOverlapping(cues, from, to);

  const patchedById = new Map<string, unknown>();
  try {
    const routes = crewRoutes("film-editor", await loadCrewOverrides());
    const patch = await provider.generateJson({
      ...filmEditorPatchPrompt({ channel, lessons, issues, shots: affectedShots, cues: patchCues }),
      schema: filmEditorPatchSchema,
      routes,
      role: "film-editor",
      tier: "quality",
    });
    for (const shot of patch.shots) {
      if (!edlSchema.shape.shots.element.safeParse(shot).success) return { edl, failed: true };
      if (!affectedIds.has(shot.shotId) || patchedById.has(shot.shotId)) return { edl, failed: true };
      patchedById.set(shot.shotId, shot);
    }
    if (patchedById.size !== affectedIds.size) return { edl, failed: true };
  } catch {
    return { edl, failed: true };
  }

  const rawShots = shots.map((shot) => patchedById.get(shot.id) ?? oldShotById.get(shot.id));
  const raw = { version: EDL_VERSION, shots: rawShots, music: edl.music, sfx: edl.sfx, coldOpen: edl.coldOpen, notes: edl.notes };
  const { edl: clamped } = clampEdl(raw, shots, channel, seconds, affectedIds);
  const unresolved = clamped.shots.some((shot) => affectedIds.has(shot.shotId) && isDeepStrictEqual(oldShotById.get(shot.shotId), shot));
  if (unresolved) return { edl, failed: true };
  return { edl: clamped, failed: false };
}
