// Phần kẹp EDL AI (Film Editor) trả về vào biên phong cách kênh — tách khỏi `edl.ts` (chỉ giữ schema + `defaultEdl`)
// để mỗi file dưới ngưỡng 400 dòng. File thuần, không I/O; `clampEdl` ở `edl.ts` gọi các hàm export ở đây.
import {
  EMOTIONS,
  EMPHASIS_TAGS,
  PACES,
  type CameraMove,
  type ChannelId,
  type ChannelStyle,
  type Emphasis,
  type Grade,
  type SfxType,
  type TransitionType,
} from "./channel-style";
import { HISTORY_MUSIC_MOODS } from "./history-defaults";
import type { DirectorShot, EdlColdOpen, EdlMusicSegment, EdlSfxEvent, EdlShot } from "./edl";

/** `true` khi `value` là object thường (không `null`, không mảng) — dùng để lọc JSON AI trả về trước khi đọc field. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clampEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Map `shotId → shot AI trả về`, giữ phần tử khớp ĐẦU TIÊN khi `shotId` trùng nhau. */
function rawShotsById(rawShots: unknown): Map<string, unknown> {
  const byId = new Map<string, unknown>();
  if (!Array.isArray(rawShots)) return byId;
  for (const item of rawShots) {
    if (isPlainObject(item) && typeof item.shotId === "string" && !byId.has(item.shotId)) {
      byId.set(item.shotId, item);
    }
  }
  return byId;
}

const ZOOM_MIN = 1.0;

/** `NaN`/không phải số → 1.0 (biên an toàn); vượt `maxZoom` của kênh → kẹp về `maxZoom`. */
function clampZoom(value: unknown, maxZoom: number, fixes: string[]): number {
  if (typeof value !== "number" || Number.isNaN(value)) return ZOOM_MIN;
  if (value > maxZoom) {
    fixes.push(`camera.zoom vượt ${maxZoom} của kênh → kẹp về ${maxZoom}`);
    return maxZoom;
  }
  return Math.max(ZOOM_MIN, value);
}

function clampCamera(raw: unknown, style: ChannelStyle, base: EdlShot["camera"], fixes: string[]): EdlShot["camera"] {
  if (!isPlainObject(raw)) return base;
  const requestedMove = raw.move;
  const move = style.cameraMoves.includes(requestedMove as CameraMove) ? (requestedMove as CameraMove) : base.move;
  return {
    move,
    zoomFrom: clampZoom(raw.zoomFrom, style.maxZoom, fixes),
    zoomTo: clampZoom(raw.zoomTo, style.maxZoom, fixes),
  };
}

/** Giây chuyển cảnh: không vượt trần tuyệt đối của kênh VÀ không vượt 40% độ dài shot (chuyển cảnh không được nuốt cả shot). */
const TRANSITION_SECONDS_SHOT_RATIO = 0.4;

type ClampTransitionSecondsInput = { value: unknown; fallback: number; style: ChannelStyle; shotDuration: number; fixes: string[] };

function clampTransitionSeconds({ value, fallback, style, shotDuration, fixes }: ClampTransitionSecondsInput): number {
  const requested = typeof value === "number" && !Number.isNaN(value) && value >= 0 ? value : fallback;
  const cap = Math.max(0, Math.min(style.maxTransitionSeconds, TRANSITION_SECONDS_SHOT_RATIO * shotDuration));
  if (requested > cap) {
    fixes.push(`transitionIn.seconds ${requested} vượt biên ${cap} (trần kênh/40% shot) → kẹp`);
    return cap;
  }
  return requested;
}

type ClampTransitionInput = { raw: unknown; style: ChannelStyle; base: EdlShot["transitionIn"]; shotDuration: number; fixes: string[] };

function clampTransition({ raw, style, base, shotDuration, fixes }: ClampTransitionInput): EdlShot["transitionIn"] {
  if (!isPlainObject(raw)) return base;
  const requestedType = raw.type;
  const seconds = clampTransitionSeconds({ value: raw.seconds, fallback: base.seconds, style, shotDuration, fixes });
  if (!style.transitions.includes(requestedType as TransitionType)) {
    fixes.push(`transitionIn "${String(requestedType)}" không hợp phong cách kênh → cut`);
    return { type: "cut", seconds };
  }
  return { type: requestedType as TransitionType, seconds };
}

function clampGrade(raw: unknown, style: ChannelStyle, fallback: Grade): Grade {
  return style.grades.includes(raw as Grade) ? (raw as Grade) : fallback;
}

function clampEmphasis(raw: unknown): Emphasis[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((value): value is Emphasis => (EMPHASIS_TAGS as readonly string[]).includes(value));
}

type ClampShotInput = { raw: unknown; base: EdlShot; style: ChannelStyle; shotDuration: number; fixes: string[] };

function clampShot({ raw, base, style, shotDuration, fixes }: ClampShotInput): EdlShot {
  if (!isPlainObject(raw)) return base;
  return {
    shotId: base.shotId,
    emotion: clampEnum(raw.emotion, EMOTIONS, base.emotion),
    pace: clampEnum(raw.pace, PACES, base.pace),
    camera: clampCamera(raw.camera, style, base.camera, fixes),
    transitionIn: clampTransition({ raw: raw.transitionIn, style, base: base.transitionIn, shotDuration, fixes }),
    grade: clampGrade(raw.grade, style, base.grade),
    emphasis: clampEmphasis(raw.emphasis),
  };
}

const SECONDS_PER_MINUTE = 60;

/**
 * Quá `maxNonCutPerMinute` của kênh trong một phút → chuyển cảnh THUỘC `cappedTransitions` dư ra bị ép thành
 * cắt cứng. Trong số dư của một phút, ưu tiên GIỮ nguyên chuyển cảnh của shot CHƯA sửa (`patchedIds` rỗng khi
 * dựng lần đầu) và ép CUT những shot vừa được Film Editor vá trước (vòng sửa, §8.3) — tránh vòng sửa vô tình
 * đổi phong cách của các shot cũ đã qua nghiệm thu chỉ vì vài shot mới chạm trần phút đó.
 */
function limitNonCutPerMinute(edlShots: EdlShot[], shots: DirectorShot[], style: ChannelStyle, fixes: string[], patchedIds: ReadonlySet<string> = new Set()): EdlShot[] {
  const indicesByMinute = new Map<number, number[]>();
  edlShots.forEach((shot, i) => {
    if (!style.cappedTransitions.includes(shot.transitionIn.type)) return;
    const minute = Math.floor(shots[i].start / SECONDS_PER_MINUTE);
    const indices = indicesByMinute.get(minute) ?? [];
    indices.push(i);
    indicesByMinute.set(minute, indices);
  });

  const cutIndices = new Set<number>();
  for (const [minute, indices] of indicesByMinute) {
    if (indices.length <= style.maxNonCutPerMinute) continue;
    fixes.push(`quá ${style.maxNonCutPerMinute} chuyển cảnh/phút ở phút ${minute} → cut`);
    const byPatchedLast = [...indices].sort((a, b) => Number(patchedIds.has(shots[a].id)) - Number(patchedIds.has(shots[b].id)) || a - b);
    for (const index of byPatchedLast.slice(style.maxNonCutPerMinute)) cutIndices.add(index);
  }

  return edlShots.map((shot, i) => (cutIndices.has(i) ? { ...shot, transitionIn: { type: "cut" as TransitionType, seconds: shot.transitionIn.seconds } } : shot));
}

type ClampEdlShotsInput = { rawShots: unknown; shots: DirectorShot[]; base: EdlShot[]; style: ChannelStyle; fixes: string[]; patchedIds?: ReadonlySet<string> };

/** Kẹp toàn bộ danh sách shot: khớp theo `shotId` (Map, giữ phần tử trùng đầu tiên), điền mặc định khi thiếu, rồi giới hạn chuyển cảnh/phút (`patchedIds` ưu tiên ép cut khi vượt trần, xem `limitNonCutPerMinute`). */
export function clampEdlShots({ rawShots, shots, base, style, fixes, patchedIds }: ClampEdlShotsInput): EdlShot[] {
  const rawShotMap = rawShotsById(rawShots);
  const clampedShots = shots.map((shot, i) =>
    clampShot({ raw: rawShotMap.get(shot.id), base: base[i], style, shotDuration: shot.end - shot.start, fixes }),
  );
  return limitNonCutPerMinute(clampedShots, shots, style, fixes, patchedIds);
}

/** Mood nhạc kênh cho phép — dùng để kẹp `music[].mood` AI trả về; chuyện đời tĩnh/cảm xúc nên chỉ 2 mood dịu. */
const MUSIC_MOODS_BY_CHANNEL: Record<ChannelId, readonly string[]> = {
  "lich-su": Object.keys(HISTORY_MUSIC_MOODS),
  "chuyen-doi": ["calm", "elegy"],
};

const DEFAULT_MUSIC_SEGMENT_GAIN = 0.3;
const MUSIC_GAIN_MAX = 1;
const MUSIC_GAIN_MIN = 0;

function clampMusicGain(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) return DEFAULT_MUSIC_SEGMENT_GAIN;
  return Math.min(MUSIC_GAIN_MAX, Math.max(MUSIC_GAIN_MIN, value));
}

function numbersWithin(value: unknown, from: number, to: number): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is number => typeof v === "number" && !Number.isNaN(v) && v >= from && v <= to);
}

type RawMusicSegment = { from: number; to: number; mood: string; gain: number; swellAt: number[]; dropAt: number[] };

/** Mood của đoạn mặc định bao phủ mốc `at` — dùng làm fallback khi AI gửi mood ngoài kênh. */
function baseMoodAt(base: EdlMusicSegment[], at: number): string {
  const covering = base.find((segment) => at >= segment.from && at < segment.to);
  return covering?.mood ?? base[0]?.mood ?? "calm";
}

function parseMusicSegment(rawSegment: unknown, channel: ChannelId, base: EdlMusicSegment[]): RawMusicSegment | null {
  if (!isPlainObject(rawSegment)) return null;
  const from = typeof rawSegment.from === "number" && !Number.isNaN(rawSegment.from) && rawSegment.from >= 0 ? rawSegment.from : 0;
  const to = typeof rawSegment.to === "number" && !Number.isNaN(rawSegment.to) ? rawSegment.to : from;
  const requestedMood = typeof rawSegment.mood === "string" ? rawSegment.mood : undefined;
  const allowedMoods = MUSIC_MOODS_BY_CHANNEL[channel];
  const mood = requestedMood && allowedMoods.includes(requestedMood) ? requestedMood : baseMoodAt(base, from);
  return {
    from,
    to,
    mood,
    gain: clampMusicGain(rawSegment.gain),
    swellAt: numbersWithin(rawSegment.swellAt, from, to),
    dropAt: numbersWithin(rawSegment.dropAt, from, to),
  };
}

type ClampMusicInput = { raw: unknown; seconds: number; channel: ChannelId; base: EdlMusicSegment[]; fixes: string[] };

/** Thiếu/không phải mảng → giữ mặc định; cắt về `seconds` của video; cắt phần chồng lấp (đoạn sau nhường đoạn trước); bỏ đoạn rỗng/ngược; mood lạ → mood mặc định của đoạn đó. */
export function clampMusic({ raw, seconds, channel, base, fixes }: ClampMusicInput): EdlMusicSegment[] {
  if (!Array.isArray(raw)) return base;
  const parsedSegments = raw
    .map((item) => parseMusicSegment(item, channel, base))
    .filter((segment): segment is RawMusicSegment => segment !== null);
  parsedSegments.sort((a, b) => a.from - b.from);

  const playableSegments: EdlMusicSegment[] = [];
  let playedUntil = 0;
  for (const segment of parsedSegments) {
    let from = segment.from;
    let to = segment.to;
    if (from < playedUntil) {
      fixes.push("đoạn nhạc chồng nhau → cắt đoạn sau");
      from = playedUntil;
    }
    if (to > seconds) {
      fixes.push(`music.to vượt ${seconds}s → kẹp về ${seconds}`);
      to = seconds;
    }
    if (to <= from) continue;
    playableSegments.push({ ...segment, from, to });
    playedUntil = to;
  }
  return playableSegments;
}

const DEFAULT_SFX_DURATION = 1.0;
const MAX_SFX_DURATION = 10;
const DEFAULT_SFX_GAIN = 0.6;
const SFX_GAIN_MIN = 0;
const SFX_GAIN_MAX = 1.5;
const MAX_SFX_PER_MINUTE = 4;

function clampSfxGain(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) return DEFAULT_SFX_GAIN;
  return Math.min(SFX_GAIN_MAX, Math.max(SFX_GAIN_MIN, value));
}

function clampSfxDuration(value: unknown): number {
  const requested = typeof value === "number" && value >= 0 ? value : DEFAULT_SFX_DURATION;
  return Math.min(MAX_SFX_DURATION, requested);
}

function parseSfxEvent(item: unknown, style: ChannelStyle): EdlSfxEvent | null {
  if (!isPlainObject(item)) return null;
  if (!style.sfx.includes(item.type as SfxType)) return null;
  if (typeof item.at !== "number" || Number.isNaN(item.at)) return null;
  return { type: item.type as SfxType, at: item.at, duration: clampSfxDuration(item.duration), gain: clampSfxGain(item.gain) };
}

/** Giữ tối đa `MAX_SFX_PER_MINUTE` sfx mỗi phút (theo `at`, sớm nhất giữ trước) — sfx thừa trong phút bị bỏ. */
function limitSfxPerMinute(events: EdlSfxEvent[], fixes: string[]): EdlSfxEvent[] {
  const sorted = [...events].sort((a, b) => a.at - b.at);
  const countByMinute = new Map<number, number>();
  return sorted.filter((event) => {
    const minute = Math.floor(event.at / SECONDS_PER_MINUTE);
    const count = (countByMinute.get(minute) ?? 0) + 1;
    countByMinute.set(minute, count);
    if (count <= MAX_SFX_PER_MINUTE) return true;
    fixes.push(`quá ${MAX_SFX_PER_MINUTE} sfx/phút ở phút ${minute} → bỏ`);
    return false;
  });
}

type ClampSfxInput = { raw: unknown; seconds: number; style: ChannelStyle; base: EdlSfxEvent[]; fixes: string[] };

/** Thiếu/không phải mảng → giữ mặc định; bỏ sfx không hợp kênh/`at` âm hoặc ngoài thời lượng video; kẹp `gain`/`duration`; giới hạn số sfx/phút. */
export function clampSfx({ raw, seconds, style, base, fixes }: ClampSfxInput): EdlSfxEvent[] {
  if (!Array.isArray(raw)) return base;
  const inRange = raw.map((item) => parseSfxEvent(item, style)).filter((event): event is EdlSfxEvent => {
    if (event === null) return false;
    if (event.at < 0 || event.at > seconds) {
      fixes.push(`sfx.at ${event.at} ngoài [0, ${seconds}] bị bỏ`);
      return false;
    }
    return true;
  });
  return limitSfxPerMinute(inRange, fixes);
}

/** Tổng độ dài tư liệu nguồn (giây) của các shot đạo diễn khớp `shotIds` — cold open không thể dài hơn tư liệu có. */
function sourceDurationOf(shots: DirectorShot[], shotIds: string[]): number {
  const durationById = new Map(shots.map((shot) => [shot.id, shot.end - shot.start]));
  return shotIds.reduce((total, id) => total + (durationById.get(id) ?? 0), 0);
}

/** Bỏ `id` lặp, giữ lần xuất hiện ĐẦU TIÊN — thứ tự còn lại giữ đúng thứ tự AI gửi (thứ tự trailer là chủ ý). */
function dedupeIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  return unique;
}

const EMPTY_COLD_OPEN: EdlColdOpen = { shotIds: [], seconds: 0 };

type ClampColdOpenInput = { raw: unknown; shots: DirectorShot[]; channel: ChannelId; style: ChannelStyle; base: EdlColdOpen; fixes: string[] };

/**
 * Bỏ `shotIds` không khớp shot đạo diễn nào; kẹp `seconds` vào biên `coldOpenSeconds` của kênh, không vượt tư
 * liệu nguồn thực có. Chuyện đời không có mở đầu trailer (quyết định kênh) → luôn rỗng, bất kể AI gửi gì.
 */
export function clampColdOpen({ raw, shots, channel, style, base, fixes }: ClampColdOpenInput): EdlColdOpen {
  if (channel === "chuyen-doi") return EMPTY_COLD_OPEN;
  if (!isPlainObject(raw)) return base;

  const validIds = new Set(shots.map((shot) => shot.id));
  const requestedIds = Array.isArray(raw.shotIds) ? raw.shotIds : [];
  const knownIds = requestedIds.filter((id): id is string => typeof id === "string" && validIds.has(id));
  if (knownIds.length !== requestedIds.length) fixes.push("coldOpen.shotIds lạ bị bỏ");
  const shotIds = dedupeIds(knownIds);
  if (shotIds.length !== knownIds.length) fixes.push("coldOpen.shotIds trùng bị bỏ (giữ lần xuất hiện đầu)");

  const [min, max] = style.coldOpenSeconds;
  const available = sourceDurationOf(shots, shotIds);
  if (available < min) {
    fixes.push(`coldOpen không đủ ${min}s tư liệu nguồn (chỉ có ${available}s) → dùng mặc định`);
    return base;
  }

  const upperBound = Math.min(max, available);
  const requestedSeconds = typeof raw.seconds === "number" && !Number.isNaN(raw.seconds) ? raw.seconds : base.seconds;
  let seconds = requestedSeconds;
  if (seconds < min || seconds > upperBound) {
    fixes.push(`coldOpen.seconds kẹp về [${min}, ${upperBound}]`);
    seconds = Math.min(upperBound, Math.max(min, seconds));
  }
  return { shotIds, seconds };
}

