// Bản dựng (EDL) của Film Editor — schema zod dùng chung 2 kênh (spec §7.1) + `defaultEdl` tái tạo đúng hành vi
// dựng hiện tại (không AI) + `clampEdl` xác thực/kẹp EDL AI trả về vào biên phong cách kênh. File thuần, không
// ffmpeg/fs: renderer đọc `Edl` rồi mới chạm I/O.
import { z } from "zod";
import type { Shot } from "@/lib/story/storyboard";
import { drumBeats, moodOfShot, musicPlan, shoutBeats, type MusicMood } from "@/../pipeline/history-audio";
import { coldOpenShots } from "@/../pipeline/history-coldopen";
import {
  CHANNEL_STYLE,
  GRADES,
  PACES,
  SFX_TYPES,
  TRANSITION_TYPES,
  type ChannelId,
  type ChannelStyle,
  type Grade,
  type SfxType,
  type TransitionType,
} from "./channel-style";

/** Cảm xúc chủ đạo của một shot — Film Editor gán, Colorist/QC đọc lại để chấm nhất quán. */
export const EMOTIONS = ["tension", "sadness", "triumph", "calm", "awe", "dread"] as const;
export type Emotion = (typeof EMOTIONS)[number];

/** Đường máy quay; khớp `cameraMove` của `pipeline/scene-art.ts` (lịch sử) và renderer chuyện đời. */
export const CAMERA_MOVES = ["hold", "push_in", "pull_out", "pan_left", "pan_right", "tilt_up"] as const;
export type CameraMove = (typeof CAMERA_MOVES)[number];

/** Danh sách đóng các nhấn nhá dựng — `hero_clip` là cảnh Video Artist (P2, §7.2) có thể làm clip động. */
export const EMPHASIS_TAGS = ["title_card_slam", "freeze_frame", "hero_clip"] as const;
export type Emphasis = (typeof EMPHASIS_TAGS)[number];

/** Shot đạo diễn đưa cho Film Editor — tối giản, đủ cho EDL; `id` do `shotIdOf` gán khi xếp mốc giây. */
export type DirectorShot = {
  id: string;
  start: number;
  end: number;
  kind?: string;
  camera?: "hold" | "push" | "pan";
  sfx?: string[];
  battles?: string[];
};

/** EDL hiện tại chỉ hỗ trợ version 1 (spec §7.1); đổi version là đổi JSON shape, phải bump cùng migration. */
export const EDL_VERSION = 1;

export const edlSchema = z.object({
  version: z.literal(EDL_VERSION),
  shots: z.array(
    z.object({
      shotId: z.string().min(1),
      emotion: z.enum(EMOTIONS),
      pace: z.enum(PACES),
      camera: z.object({
        move: z.enum(CAMERA_MOVES),
        zoomFrom: z.number(),
        zoomTo: z.number(),
      }),
      transitionIn: z.object({
        type: z.enum(TRANSITION_TYPES),
        seconds: z.number(),
      }),
      grade: z.enum(GRADES),
      emphasis: z.array(z.enum(EMPHASIS_TAGS)),
    }),
  ),
  music: z.array(
    z.object({
      from: z.number(),
      to: z.number(),
      mood: z.string().min(1),
      gain: z.number(),
      swellAt: z.array(z.number()),
      dropAt: z.array(z.number()),
    }),
  ),
  sfx: z.array(
    z.object({
      type: z.enum(SFX_TYPES),
      at: z.number(),
      duration: z.number(),
      gain: z.number(),
    }),
  ),
  coldOpen: z.object({
    shotIds: z.array(z.string()),
    seconds: z.number(),
  }),
  notes: z.string(),
});

export type Edl = z.infer<typeof edlSchema>;
export type EdlShot = Edl["shots"][number];
export type EdlMusicSegment = Edl["music"][number];
export type EdlSfxEvent = Edl["sfx"][number];
export type EdlColdOpen = Edl["coldOpen"];

const SHOT_ID_WIDTH = 3;

/** Mã shot ổn định theo thứ tự đạo diễn chia cảnh — dùng khi gán `DirectorShot.id` từ `Shot[]` (vd `"s012"`). */
export function shotIdOf(index: number): string {
  return `s${String(index).padStart(SHOT_ID_WIDTH, "0")}`;
}

type HistoryShot = Shot & { sourceIndex: number };

/** Khoác `DirectorShot` thành `Shot` tối giản để tái dùng đúng `moodOfShot`/`coldOpenShots` hiện có (chỉ đọc field). */
function toHistoryShot(shot: DirectorShot, sourceIndex: number): HistoryShot {
  return {
    kind: "art",
    from: 0,
    to: 0,
    camera: shot.camera ?? "hold",
    sfx: (shot.sfx ?? []) as Shot["sfx"],
    battles: shot.battles,
    start: shot.start,
    end: shot.end,
    sourceIndex,
  };
}

const CAMERA_ZOOM_HOLD: EdlShot["camera"] = { move: "hold", zoomFrom: 1.0, zoomTo: 1.02 };
const CAMERA_ZOOM_PUSH: EdlShot["camera"] = { move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 };
const CAMERA_ZOOM_PAN: EdlShot["camera"] = { move: "pan_right", zoomFrom: 1.12, zoomTo: 1.12 };

/** Máy quay mặc định theo cảnh đạo diễn — khớp `cameraMove` trong `pipeline/scene-art.ts`. */
function cameraFromDirector(camera: DirectorShot["camera"]): EdlShot["camera"] {
  if (camera === "push") return CAMERA_ZOOM_PUSH;
  if (camera === "pan") return CAMERA_ZOOM_PAN;
  return CAMERA_ZOOM_HOLD;
}

const DEFAULT_TRANSITION_SECONDS = 0.4;
const CHUYEN_DOI_CROSSFADE_SECONDS = 0.8;

/** Chuyển cảnh mặc định: lịch sử luôn cắt cứng (hành vi `concat -c copy` hiện tại); chuyện đời crossfade (hằng `FADE` hiện tại) trừ shot đầu. */
function defaultTransitionFor(channel: ChannelId, shotIndex: number): EdlShot["transitionIn"] {
  if (channel === "chuyen-doi" && shotIndex > 0) {
    return { type: "crossfade", seconds: CHUYEN_DOI_CROSSFADE_SECONDS };
  }
  return { type: "cut", seconds: DEFAULT_TRANSITION_SECONDS };
}

const CHANNEL_DEFAULT_GRADE: Record<ChannelId, Grade> = {
  "lich-su": "sepia_warm",
  "chuyen-doi": "neutral",
};

/** Cảm xúc shot suy từ không khí nhạc hiện có (`moodOfShot`) — chỉ áp dụng kênh lịch sử. */
const MOOD_TO_EMOTION: Record<MusicMood, Emotion> = {
  calm: "calm",
  march: "calm",
  battle: "tension",
  elegy: "sadness",
};

const DEFAULT_MUSIC_GAIN = 0.3;
const DRUM_SFX_DURATION = 1.6;
const DRUM_SFX_GAIN = 1.3;
const SHOUT_SFX_DURATION = 2.4;
const SHOUT_SFX_GAIN = 0.75;

/** EDL kênh lịch sử: nhạc theo `musicPlan`, trống/tiếng hô theo `drumBeats`/`shoutBeats`, mở đầu theo `coldOpenShots`. */
function historyDefaults(shots: DirectorShot[], historyShots: HistoryShot[], seconds: number) {
  const music: EdlMusicSegment[] = musicPlan(historyShots).map((segment) => ({
    from: segment.start,
    to: segment.end,
    mood: segment.mood,
    gain: DEFAULT_MUSIC_GAIN,
    swellAt: [],
    dropAt: [],
  }));
  const sfx: EdlSfxEvent[] = [
    ...drumBeats(historyShots, seconds).map((at) => ({ type: "drum" as SfxType, at, duration: DRUM_SFX_DURATION, gain: DRUM_SFX_GAIN })),
    ...shoutBeats(historyShots, seconds).map((at) => ({ type: "shout" as SfxType, at, duration: SHOUT_SFX_DURATION, gain: SHOUT_SFX_GAIN })),
  ];
  const openShots = coldOpenShots(historyShots) as HistoryShot[];
  const coldOpen: EdlColdOpen = {
    shotIds: openShots.map((shot) => shots[shot.sourceIndex].id),
    seconds: openShots.at(-1)?.end ?? 0,
  };
  return { music, sfx, coldOpen };
}

const EMPTY_COLD_OPEN: EdlColdOpen = { shotIds: [], seconds: 0 };

/** Tái tạo đúng hành vi dựng hiện tại (không AI) thành một `Edl` — dùng khi AI chưa chạy hoặc EDL AI hỏng toàn bộ. */
export function defaultEdl(shots: DirectorShot[], channel: ChannelId): Edl {
  const historyShots = shots.map((shot, i) => toHistoryShot(shot, i));
  const moods = channel === "lich-su" ? historyShots.map((shot, i) => moodOfShot(shot, i === shots.length - 1)) : [];
  const grade = CHANNEL_DEFAULT_GRADE[channel];

  const edlShots: EdlShot[] = shots.map((shot, i) => ({
    shotId: shot.id,
    emotion: channel === "lich-su" ? MOOD_TO_EMOTION[moods[i]] : "calm",
    pace: "normal",
    camera: cameraFromDirector(shot.camera),
    transitionIn: defaultTransitionFor(channel, i),
    grade,
    emphasis: [],
  }));

  const seconds = shots.at(-1)?.end ?? 0;
  const { music, sfx, coldOpen } =
    channel === "lich-su" ? historyDefaults(shots, historyShots, seconds) : { music: [], sfx: [], coldOpen: EMPTY_COLD_OPEN };

  return { version: EDL_VERSION, shots: edlShots, music, sfx, coldOpen, notes: "" };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clampEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Shot AI trả về cho một `shotId`, lấy phần tử khớp ĐẦU TIÊN (shot trùng `shotId` giữ cái đầu). */
function findRawShot(rawShots: unknown, shotId: string): unknown {
  if (!Array.isArray(rawShots)) return undefined;
  return rawShots.find((item) => isPlainObject(item) && item.shotId === shotId);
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
  return {
    move: clampEnum(raw.move, CAMERA_MOVES, base.move),
    zoomFrom: clampZoom(raw.zoomFrom, style.maxZoom, fixes),
    zoomTo: clampZoom(raw.zoomTo, style.maxZoom, fixes),
  };
}

function clampTransitionSeconds(value: unknown, fallback: number): number {
  return typeof value === "number" && !Number.isNaN(value) && value >= 0 ? value : fallback;
}

function clampTransition(raw: unknown, style: ChannelStyle, base: EdlShot["transitionIn"], fixes: string[]): EdlShot["transitionIn"] {
  if (!isPlainObject(raw)) return base;
  const requested = raw.type;
  if (!style.transitions.includes(requested as TransitionType)) {
    fixes.push(`transitionIn "${String(requested)}" không hợp phong cách kênh → cut`);
    return { type: "cut", seconds: clampTransitionSeconds(raw.seconds, base.seconds) };
  }
  return { type: requested as TransitionType, seconds: clampTransitionSeconds(raw.seconds, base.seconds) };
}

function clampGrade(raw: unknown, style: ChannelStyle, fallback: Grade): Grade {
  return style.grades.includes(raw as Grade) ? (raw as Grade) : fallback;
}

function clampEmphasis(raw: unknown): Emphasis[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((value): value is Emphasis => (EMPHASIS_TAGS as readonly string[]).includes(value));
}

type ClampShotInput = { raw: unknown; base: EdlShot; style: ChannelStyle; fixes: string[] };

function clampShot({ raw, base, style, fixes }: ClampShotInput): EdlShot {
  if (!isPlainObject(raw)) return base;
  return {
    shotId: base.shotId,
    emotion: clampEnum(raw.emotion, EMOTIONS, base.emotion),
    pace: clampEnum(raw.pace, PACES, base.pace),
    camera: clampCamera(raw.camera, style, base.camera, fixes),
    transitionIn: clampTransition(raw.transitionIn, style, base.transitionIn, fixes),
    grade: clampGrade(raw.grade, style, base.grade),
    emphasis: clampEmphasis(raw.emphasis),
  };
}

const SECONDS_PER_MINUTE = 60;

/** Quá `maxNonCutPerMinute` của kênh trong một phút → các chuyển cảnh không phải cắt cứng THỪA (xuất hiện sau) thành cắt cứng. */
function limitNonCutPerMinute(edlShots: EdlShot[], shots: DirectorShot[], style: ChannelStyle, fixes: string[]): EdlShot[] {
  const countByMinute = new Map<number, number>();
  return edlShots.map((shot, i) => {
    if (shot.transitionIn.type === "cut") return shot;
    const minute = Math.floor(shots[i].start / SECONDS_PER_MINUTE);
    const count = (countByMinute.get(minute) ?? 0) + 1;
    countByMinute.set(minute, count);
    if (count <= style.maxNonCutPerMinute) return shot;
    fixes.push(`quá ${style.maxNonCutPerMinute} chuyển cảnh/phút ở phút ${minute} → cut`);
    return { ...shot, transitionIn: { type: "cut" as TransitionType, seconds: shot.transitionIn.seconds } };
  });
}

const DEFAULT_MUSIC_SEGMENT_GAIN = 0.3;
const MUSIC_GAIN_MAX = 1;
const MUSIC_GAIN_MIN = 0;

function clampMusicGain(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) return DEFAULT_MUSIC_SEGMENT_GAIN;
  return Math.min(MUSIC_GAIN_MAX, Math.max(MUSIC_GAIN_MIN, value));
}

function numbersWithin(value: unknown, from: number, to: number): number[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is number => typeof v === "number" && v >= from && v <= to);
}

type RawMusicSegment = { from: number; to: number; mood: string; gain: number; swellAt: number[]; dropAt: number[] };

function parseMusicSegment(rawSegment: unknown): RawMusicSegment | null {
  if (!isPlainObject(rawSegment)) return null;
  const from = typeof rawSegment.from === "number" && rawSegment.from >= 0 ? rawSegment.from : 0;
  const to = typeof rawSegment.to === "number" ? rawSegment.to : from;
  return {
    from,
    to,
    mood: typeof rawSegment.mood === "string" && rawSegment.mood.length > 0 ? rawSegment.mood : "calm",
    gain: clampMusicGain(rawSegment.gain),
    swellAt: numbersWithin(rawSegment.swellAt, from, to),
    dropAt: numbersWithin(rawSegment.dropAt, from, to),
  };
}

/** Kẹp đoạn nhạc AI trả về: cắt về `seconds` của video, cắt phần chồng lấp (đoạn sau nhường đoạn trước), bỏ đoạn rỗng/ngược. */
function clampMusic(raw: unknown, seconds: number, fixes: string[]): EdlMusicSegment[] {
  if (!Array.isArray(raw)) return [];
  const parsedSegments = raw.map(parseMusicSegment).filter((segment): segment is RawMusicSegment => segment !== null);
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
const DEFAULT_SFX_GAIN = 0.6;
const SFX_GAIN_MIN = 0;
const SFX_GAIN_MAX = 1.5;

function clampSfxGain(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) return DEFAULT_SFX_GAIN;
  return Math.min(SFX_GAIN_MAX, Math.max(SFX_GAIN_MIN, value));
}

function parseSfxEvent(item: unknown, style: ChannelStyle): EdlSfxEvent | null {
  if (!isPlainObject(item)) return null;
  if (!style.sfx.includes(item.type as SfxType)) return null;
  if (typeof item.at !== "number" || Number.isNaN(item.at)) return null;
  const duration = typeof item.duration === "number" && item.duration >= 0 ? item.duration : DEFAULT_SFX_DURATION;
  return { type: item.type as SfxType, at: item.at, duration, gain: clampSfxGain(item.gain) };
}

/** Bỏ sfx không hợp kênh/`at` âm hoặc ngoài thời lượng video; kẹp `gain` vào [0, 1.5]. */
function clampSfx(raw: unknown, seconds: number, style: ChannelStyle, fixes: string[]): EdlSfxEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => parseSfxEvent(item, style)).filter((event): event is EdlSfxEvent => {
    if (event === null) return false;
    if (event.at < 0 || event.at > seconds) {
      fixes.push(`sfx.at ${event.at} ngoài [0, ${seconds}] bị bỏ`);
      return false;
    }
    return true;
  });
}

type ClampColdOpenInput = { raw: unknown; shots: DirectorShot[]; style: ChannelStyle; base: EdlColdOpen; fixes: string[] };

/** Bỏ `shotIds` không khớp shot đạo diễn nào; kẹp `seconds` vào biên `coldOpenSeconds` của kênh. */
function clampColdOpen({ raw, shots, style, base, fixes }: ClampColdOpenInput): EdlColdOpen {
  if (!isPlainObject(raw)) return base;
  const validIds = new Set(shots.map((shot) => shot.id));
  const requestedIds = Array.isArray(raw.shotIds) ? raw.shotIds : [];
  const shotIds = requestedIds.filter((id): id is string => typeof id === "string" && validIds.has(id));
  if (shotIds.length !== requestedIds.length) fixes.push("coldOpen.shotIds lạ bị bỏ");

  const [min, max] = style.coldOpenSeconds;
  const requestedSeconds = typeof raw.seconds === "number" && !Number.isNaN(raw.seconds) ? raw.seconds : base.seconds;
  let seconds = requestedSeconds;
  if (seconds < min || seconds > max) {
    fixes.push(`coldOpen.seconds kẹp về [${min}, ${max}]`);
    seconds = Math.min(max, Math.max(min, seconds));
  }
  return { shotIds, seconds };
}

/**
 * Xác thực + kẹp EDL AI (Film Editor) trả về vào biên phong cách kênh. `raw` hỏng toàn bộ (không phải object)
 * → trả `defaultEdl` nguyên vẹn. Mỗi lần kẹp/bỏ giá trị ghi 1 dòng vào `fixes` (hiện trên Studio để biết AI sai gì).
 */
export function clampEdl(raw: unknown, shots: DirectorShot[], channel: ChannelId, seconds: number): { edl: Edl; fixes: string[] } {
  const base = defaultEdl(shots, channel);
  if (!isPlainObject(raw)) {
    return { edl: base, fixes: ["EDL hỏng — AI trả về không phải object, dùng dựng mặc định"] };
  }

  const style = CHANNEL_STYLE[channel];
  const fixes: string[] = [];
  const clampedShots = shots.map((shot, i) =>
    clampShot({ raw: findRawShot(raw.shots, shot.id), base: base.shots[i], style, fixes }),
  );
  const edlShots = limitNonCutPerMinute(clampedShots, shots, style, fixes);
  const music = clampMusic(raw.music, seconds, fixes);
  const sfx = clampSfx(raw.sfx, seconds, style, fixes);
  const coldOpen = clampColdOpen({ raw: raw.coldOpen, shots, style, base: base.coldOpen, fixes });
  const notes = typeof raw.notes === "string" ? raw.notes : base.notes;

  return { edl: { version: EDL_VERSION, shots: edlShots, music, sfx, coldOpen, notes }, fixes };
}
