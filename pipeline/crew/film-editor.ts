// Film Editor (spec §7.1): sinh bản dựng (EDL) theo cửa sổ ~10 phút rồi ghép lại — video dài không đọc hết
// một lượt. AI chỉ quyết camera/chuyển cảnh/grade/nhạc/SFX; code (renderer) thực thi EDL sau. File gọi AI
// (I/O qua `TextProvider`) — không phải policy/util thuần, nên được `await`/nhận provider qua tham số.
import type { TextProvider } from "@/lib/ai/types";
import { CHANNEL_STYLE, type ChannelId } from "@/lib/crew/channel-style";
import { clampEdl, defaultEdl, EDL_VERSION, type DirectorShot, type Edl, type EdlShot } from "@/lib/crew/edl";
import { clampEdlShots } from "@/lib/crew/edl-clamp";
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

export type RunFilmEditorResult = { edl: Edl; fixes: string[]; model?: string };

/** Một cửa sổ AI gọi thành công/lỗi → luôn trả về shot/nhạc/sfx thô cho ĐÚNG shot của cửa sổ đó, để ghép chung vào `clampEdl`. */
async function runWindow(
  window: FilmEditorWindow,
  input: Pick<RunFilmEditorInput, "channel" | "lessons" | "provider">,
  shots: DirectorShot[],
  cues: Cue[],
  fallback: Edl,
  routes: ReturnType<typeof crewRoutes>,
): Promise<{ shots: unknown[]; music: unknown[]; sfx: unknown[]; fixNote?: string }> {
  const windowIds = new Set(window.shotIds);
  const windowShots = shots.filter((shot) => windowIds.has(shot.id));
  const contextShots = contextShotsFor(window, shots, FILM_EDITOR_CONTEXT_SECONDS);
  const windowCues = cuesOverlapping(cues, window.from - FILM_EDITOR_CONTEXT_SECONDS, window.to + FILM_EDITOR_CONTEXT_SECONDS);
  try {
    const fragment = await input.provider.generateJson({
      ...filmEditorWindowPrompt({ channel: input.channel, lessons: input.lessons, cues: windowCues, windowShots, contextShots }),
      schema: filmEditorFragmentSchema,
      routes,
      tier: "quality",
    });
    return {
      shots: fragment.shots.filter((shot) => windowIds.has(shot.shotId)),
      music: fragment.music,
      sfx: fragment.sfx,
    };
  } catch (e) {
    return {
      shots: fallback.shots.filter((shot) => windowIds.has(shot.shotId)),
      music: fallback.music.filter((segment) => segment.from < window.to && segment.to > window.from),
      sfx: fallback.sfx.filter((event) => event.at >= window.from && event.at < window.to),
      fixNote: `Film Editor lỗi ở cửa sổ ${window.from}-${window.to}s, dùng dựng mặc định cho các shot đó: ${errorMessage(e)}`,
    };
  }
}

/**
 * Sinh EDL cho cả video: chia shot của đạo diễn thành các cửa sổ ~10 phút (spec §7.1), mỗi cửa sổ một lượt
 * AI riêng, rồi xin mở đầu trailer + ghi chú ở một lượt cuối (đọc tóm tắt toàn video). Cửa sổ nào AI lỗi
 * (kể cả hết quota mọi cửa sổ) → dùng `defaultEdl` cho đúng shot của cửa sổ đó, ghi vào `fixes`, KHÔNG ném lỗi
 * — video vẫn dựng được bằng dựng mặc định.
 */
export async function runFilmEditor(o: RunFilmEditorInput): Promise<RunFilmEditorResult> {
  const { shots, cues, channel, seconds, lessons, provider } = o;
  const routes = crewRoutes("film-editor", await loadCrewOverrides());
  const windows = editWindows(shots);
  const fallback = defaultEdl(shots, channel);

  const fixes: string[] = [];
  const rawShots: unknown[] = [];
  const rawMusic: unknown[] = [];
  const rawSfx: unknown[] = [];
  for (const window of windows) {
    const result = await runWindow(window, { channel, lessons, provider }, shots, cues, fallback, routes);
    rawShots.push(...result.shots);
    rawMusic.push(...result.music);
    rawSfx.push(...result.sfx);
    if (result.fixNote) fixes.push(result.fixNote);
  }

  let coldOpen: Edl["coldOpen"] = fallback.coldOpen;
  let notes = fallback.notes;
  try {
    const final = await provider.generateJson({
      ...filmEditorColdOpenPrompt({ channel, lessons, shots, cues }),
      schema: filmEditorFinalSchema,
      routes,
      tier: "quality",
    });
    coldOpen = final.coldOpen;
    notes = final.notes;
  } catch (e) {
    fixes.push(`Film Editor lỗi khi chọn mở đầu/ghi chú, dùng mặc định: ${errorMessage(e)}`);
  }

  const raw = { version: EDL_VERSION, shots: rawShots, music: rawMusic, sfx: rawSfx, coldOpen, notes };
  const { edl, fixes: clampFixes } = clampEdl(raw, shots, channel, seconds);
  return { edl, fixes: [...fixes, ...clampFixes], model: provider.lastModel };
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
  lessons: string;
  provider: TextProvider;
};

/**
 * Vòng sửa EDL theo lỗi QC (spec §8.3): chỉ xin AI sửa các shot bị nêu lỗi, gộp vào EDL cũ — shot không
 * liên quan GIỮ NGUYÊN THAM CHIẾU (không tạo object mới) để nơi gọi so sánh biết đúng đoạn nào đổi.
 */
export async function patchEdl(o: PatchEdlInput): Promise<Edl> {
  const { edl, issues, shots, cues, channel, lessons, provider } = o;
  const affectedIds = shotIdsFromIssues(issues, shots);
  if (affectedIds.size === 0) return edl;

  const affectedShots = shots.filter((shot) => affectedIds.has(shot.id));
  const fallback = defaultEdl(shots, channel);
  const fallbackById = new Map(fallback.shots.map((shot) => [shot.shotId, shot]));
  const from = Math.min(...affectedShots.map((shot) => shot.start)) - FILM_EDITOR_CONTEXT_SECONDS;
  const to = Math.max(...affectedShots.map((shot) => shot.end)) + FILM_EDITOR_CONTEXT_SECONDS;
  const patchCues = cuesOverlapping(cues, from, to);

  let rawShots: unknown = affectedShots.map((shot) => fallbackById.get(shot.id));
  try {
    const routes = crewRoutes("film-editor", await loadCrewOverrides());
    const patch = await provider.generateJson({
      ...filmEditorPatchPrompt({ channel, lessons, issues, shots: affectedShots, cues: patchCues }),
      schema: filmEditorPatchSchema,
      routes,
      tier: "quality",
    });
    rawShots = patch.shots;
  } catch {
    // AI lỗi → giữ `rawShots` đã gán sẵn ở trên (dựng mặc định cho đúng các shot bị nêu).
  }

  const clampedAffected: EdlShot[] = clampEdlShots({
    rawShots,
    shots: affectedShots,
    base: affectedShots.map((shot) => fallbackById.get(shot.id)!),
    style: CHANNEL_STYLE[channel],
    fixes: [],
  });
  const clampedById = new Map(clampedAffected.map((shot) => [shot.shotId, shot]));
  return { ...edl, shots: edl.shots.map((shot) => clampedById.get(shot.shotId) ?? shot) };
}
