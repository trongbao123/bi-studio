// Bản dựng (EDL) của Film Editor — schema zod dùng chung 2 kênh (spec §7.1) + `defaultEdl` tái tạo đúng hành vi
// dựng hiện tại (không AI). Phần kẹp EDL AI trả về sống ở `./edl-clamp.ts` (tách để mỗi file dưới ngưỡng 400
// dòng). File thuần, không ffmpeg/fs/child_process (import được ở client): phần thuần của kênh lịch sử sống ở
// `./history-defaults`.
import { z } from "zod";
import type { Shot } from "@/lib/story/storyboard";
import {
  coldOpenShots,
  drumBeats,
  moodOfShot,
  musicMoodSegments,
  shoutBeats,
  type MusicMood,
} from "./history-defaults";
import {
  CAMERA_MOVES,
  CHANNEL_STYLE,
  EMOTIONS,
  EMPHASIS_TAGS,
  GRADES,
  PACES,
  SFX_TYPES,
  TRANSITION_TYPES,
  type ChannelId,
  type Grade,
} from "./channel-style";
import { clampColdOpen, clampEdlShots, clampMusic, clampSfx, isPlainObject } from "./edl-clamp";

/**
 * Shot đạo diễn đưa cho Film Editor — tối giản, đủ cho EDL; `id` do `shotIdOf` gán khi xếp mốc giây.
 * `kind`/`route`/`places`/`battles`/`sfx` giữ đúng field gốc của `Shot` (lịch sử) để `moodOfShot`/`tension`
 * suy đúng không khí — KHÔNG ép về một loại cố định, kẻo nhạc/mở đầu sai với hành vi hôm nay.
 */
export type DirectorShot = {
  id: string;
  start: number;
  end: number;
  kind?: Shot["kind"];
  camera?: "hold" | "push" | "pan";
  sfx?: string[];
  battles?: string[];
  route?: string[];
  places?: string[];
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

const SHOT_ID_WIDTH = 4;

/** Mã shot ổn định theo thứ tự đạo diễn chia cảnh — dùng khi gán `DirectorShot.id` từ `Shot[]` (vd `"s0012"`). */
export function shotIdOf(index: number): string {
  return `s${String(index).padStart(SHOT_ID_WIDTH, "0")}`;
}

type HistoryShot = Shot & { sourceIndex: number };

const DEFAULT_SHOT_KIND: Shot["kind"] = "art";

/** Khoác `DirectorShot` thành `Shot` tối giản để tái dùng đúng `moodOfShot`/`coldOpenShots` hiện có — giữ nguyên
 * `kind`/`route`/`places`/`battles` của shot gốc (chỉ `kind` có mặc định khi đạo diễn không gửi). */
function toHistoryShot(shot: DirectorShot, sourceIndex: number): HistoryShot {
  return {
    kind: shot.kind ?? DEFAULT_SHOT_KIND,
    from: 0,
    to: 0,
    camera: shot.camera ?? "hold",
    sfx: (shot.sfx ?? []) as Shot["sfx"],
    battles: shot.battles,
    route: shot.route,
    places: shot.places,
    start: shot.start,
    end: shot.end,
    sourceIndex,
  };
}

/** Máy quay đứng yên chuẩn kênh lịch sử — export để `pipeline/history-art-cache.ts` ép lại camera của các phần
 * render cùng một tranh (AC-2 review vòng 1 HISTORY-FEWER-IMAGES: `styleOverrideFor` lấy camera từ EDL, không
 * phải từ `shot.camera`, nên phải ép đúng ở tầng EDL mới có hiệu lực thật). */
export const CAMERA_ZOOM_HOLD: EdlShot["camera"] = { move: "hold", zoomFrom: 1.0, zoomTo: 1.02 };
const CAMERA_ZOOM_PUSH: EdlShot["camera"] = { move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 };
const CAMERA_ZOOM_PAN: EdlShot["camera"] = { move: "pan_right", zoomFrom: 1.12, zoomTo: 1.12 };

/** Máy quay mặc định theo cảnh đạo diễn (kênh lịch sử) — khớp `cameraMove` trong `pipeline/scene-art.ts`. */
function cameraFromDirector(camera: DirectorShot["camera"]): EdlShot["camera"] {
  if (camera === "push") return CAMERA_ZOOM_PUSH;
  if (camera === "pan") return CAMERA_ZOOM_PAN;
  return CAMERA_ZOOM_HOLD;
}

/**
 * Lượng zoom tối đa của máy quay xoay vòng mặc định (không AI) — NGUỒN DUY NHẤT: `pipeline/render-timeline.ts`
 * export `ZOOM` TỪ hằng này (`export const ZOOM = DEFAULT_SHOT_ZOOM`) thay vì khai một số riêng, để đổi một chỗ
 * là đổi cả hai nơi dùng (renderer không-EDL và EDL mặc định `chuyen-doi` dưới đây — CHỈ chuyện đời, kênh lịch sử
 * dùng `cameraFromDirector`/`CAMERA_ZOOM_*` cố định, không đụng hằng này).
 * Chủ kênh 6/12/2026 chê cảnh chuyện đời "zoom rồi rung rung như nghiệp dư" → hạ từ 0,06 xuống ≤5% (LIFE-VOICE-CLEAN AC-4).
 */
export const DEFAULT_SHOT_ZOOM = 0.05;

/**
 * Máy quay mặc định (không AI) theo chu kỳ xoay vòng `MOTIONS` hiện có ở `pipeline/render-timeline.ts`
 * (`["in","left","out","right","up","in"]`, lấy theo `(imageIndex*2) % 6` — đúng công thức máy quay của
 * SHOT ĐẦU mỗi ảnh). Vì `gcd(2,6)=2`, công thức đó chỉ bao giờ rơi vào chỉ số chẵn 0/2/4 = "in"/"out"/"up"
 * → chu kỳ 3 đường máy quay, lặp lại theo `imageIndex % 3`.
 */
const CHUYEN_DOI_DEFAULT_CAMERA_CYCLE: EdlShot["camera"][] = [
  { move: "push_in", zoomFrom: 1.0, zoomTo: 1 + DEFAULT_SHOT_ZOOM }, // "in"
  { move: "pull_out", zoomFrom: 1 + DEFAULT_SHOT_ZOOM, zoomTo: 1.0 }, // "out"
  { move: "tilt_up", zoomFrom: 1.0, zoomTo: 1 + DEFAULT_SHOT_ZOOM }, // "up"
];

/** Máy quay mặc định của ảnh `imageIndex` cho kênh chuyện đời — xem `CHUYEN_DOI_DEFAULT_CAMERA_CYCLE`. */
function chuyenDoiDefaultCamera(imageIndex: number): EdlShot["camera"] {
  return CHUYEN_DOI_DEFAULT_CAMERA_CYCLE[imageIndex % CHUYEN_DOI_DEFAULT_CAMERA_CYCLE.length];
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
const MOOD_TO_EMOTION: Record<MusicMood, EdlShot["emotion"]> = {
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

/** EDL kênh lịch sử: nhạc theo `musicMoodSegments`, trống/tiếng hô theo `drumBeats`/`shoutBeats`, mở đầu theo `coldOpenShots`. */
function historyDefaults(shots: DirectorShot[], historyShots: HistoryShot[], seconds: number) {
  const music: EdlMusicSegment[] = musicMoodSegments(historyShots).map((segment) => ({
    from: segment.start,
    to: segment.end,
    mood: segment.mood,
    gain: DEFAULT_MUSIC_GAIN,
    swellAt: [],
    dropAt: [],
  }));
  const sfx: EdlSfxEvent[] = [
    ...drumBeats(historyShots, seconds).map((at) => ({ type: "drum" as EdlSfxEvent["type"], at, duration: DRUM_SFX_DURATION, gain: DRUM_SFX_GAIN })),
    ...shoutBeats(historyShots, seconds).map((at) => ({ type: "shout" as EdlSfxEvent["type"], at, duration: SHOUT_SFX_DURATION, gain: SHOUT_SFX_GAIN })),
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
    // Chuyện đời: `shot.camera` của Shot đạo diễn không mang nghĩa máy quay video dài (khác lịch sử) —
    // máy quay mặc định theo CHU KỲ XOAY VÒNG của ảnh (`chuyenDoiDefaultCamera`), không theo đạo diễn.
    camera: channel === "chuyen-doi" ? chuyenDoiDefaultCamera(i) : cameraFromDirector(shot.camera),
    transitionIn: defaultTransitionFor(channel, i),
    grade,
    emphasis: [],
  }));

  const seconds = shots.at(-1)?.end ?? 0;
  const { music, sfx, coldOpen } =
    channel === "lich-su" ? historyDefaults(shots, historyShots, seconds) : { music: [], sfx: [], coldOpen: EMPTY_COLD_OPEN };

  return { version: EDL_VERSION, shots: edlShots, music, sfx, coldOpen, notes: "" };
}

/**
 * Xác thực + kẹp EDL AI (Film Editor) trả về vào biên phong cách kênh. `raw` hỏng toàn bộ (không phải object)
 * → trả `defaultEdl` nguyên vẹn. Mỗi lần kẹp/bỏ giá trị ghi 1 dòng vào `fixes` (hiện trên Studio để biết AI sai gì).
 * `patchedIds` (vòng sửa §8.3): shot Film Editor vừa vá — khi trần chuyển cảnh/phút bị vượt, ưu tiên ép các
 * shot này thành cắt cứng trước, giữ nguyên phong cách shot cũ chưa sửa (xem `limitNonCutPerMinute`).
 */
export function clampEdl(raw: unknown, shots: DirectorShot[], channel: ChannelId, seconds: number, patchedIds?: ReadonlySet<string>): { edl: Edl; fixes: string[] } { // clean-scan-allow: 5 tham số positional đã có từ Task 5 (nhiều call site cũ dùng vị trí); `patchedIds` chỉ thêm optional cho vòng sửa Task 11, gộp object sẽ phá mọi call site hiện có ngoài phạm vi task này
  const base = defaultEdl(shots, channel);
  if (!isPlainObject(raw)) {
    return { edl: base, fixes: ["EDL hỏng — AI trả về không phải object, dùng dựng mặc định"] };
  }

  const style = CHANNEL_STYLE[channel];
  const fixes: string[] = [];
  const edlShots = clampEdlShots({ rawShots: raw.shots, shots, base: base.shots, style, fixes, patchedIds });
  const music = clampMusic({ raw: raw.music, seconds, channel, base: base.music, fixes });
  const sfx = clampSfx({ raw: raw.sfx, seconds, style, base: base.sfx, fixes });
  const coldOpen = clampColdOpen({ raw: raw.coldOpen, shots, channel, style, base: base.coldOpen, fixes });
  const notes = typeof raw.notes === "string" ? raw.notes : base.notes;

  return { edl: { version: EDL_VERSION, shots: edlShots, music, sfx, coldOpen, notes }, fixes };
}
