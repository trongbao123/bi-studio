// Phần THUẦN (không fs/ffmpeg/child_process) của dựng kênh lịch sử — tách khỏi `pipeline/history-audio.ts` và
// `pipeline/history-coldopen.ts` (2 file đó còn giữ phần ffmpeg, re-export lại từ đây) để `src/lib/crew/edl.ts`
// import được ở phía client mà không kéo theo tiến trình con. Hành vi giữ nguyên 1:1 — chỉ đổi chỗ ở.
import type { Shot } from "@/lib/story/storyboard";

/**
 * Nhạc theo không khí từng đoạn — dùng lại kho nhạc Kevin MacLeod (CC BY 4.0) đã có trong repo,
 * xem `pipeline/music/README.txt`; mô tả video BẮT BUỘC ghi công.
 */
export const HISTORY_MUSIC_MOODS = {
  calm: ["Eastern Thought.mp3", "Ishikari Lore.mp3", "Long Note Two.mp3"],
  march: ["Asian Drums.mp3", "Rites.mp3", "Shamanistic.mp3"],
  battle: ["Lord of the Land.mp3", "Mystic Force.mp3", "Darkest Child.mp3"],
  elegy: ["Heartbreaking.mp3", "Long Note Two.mp3"],
} as const;

export type MusicMood = keyof typeof HISTORY_MUSIC_MOODS;

/** Không khí của một cảnh; cảnh cuối video luôn là nhạc kết. */
export function moodOfShot(shot: Shot, isLast: boolean): MusicMood {
  if (isLast) return "elegy";
  if (shot.battles?.length) return "battle";
  if (shot.route?.length) return "march";
  if (shot.kind === "card" || shot.kind === "art") return "calm";
  return "march";
}

/** Một đoạn nhạc theo mood, chưa gắn file bài hát (gắn ở `pipeline/history-audio.ts`, cần chọn đường dẫn đĩa). */
export type MusicMoodSegment = { mood: MusicMood; start: number; end: number };

/** Gộp các cảnh liền nhau cùng không khí thành một đoạn nhạc. */
export function musicMoodSegments(shots: Shot[]): MusicMoodSegment[] {
  const segments: MusicMoodSegment[] = [];
  shots.forEach((shot, i) => {
    const mood = moodOfShot(shot, i === shots.length - 1);
    const previous = segments.at(-1);
    if (previous && previous.mood === mood) previous.end = shot.end;
    else segments.push({ mood, start: shot.start, end: shot.end });
  });
  return segments;
}

/** Trống dồn mở đầu video (nhanh dần). */
const OPENING_DRUMS = [0, 0.5, 0.9, 1.2, 1.42, 1.6];

/** Mốc giây đánh trống: dồn ở đầu video + một nhịp khi vào mỗi cảnh giao chiến. */
export function drumBeats(shots: Shot[], seconds: number): number[] {
  const battles = shots.filter((s) => s.battles?.length).map((s) => s.start);
  return [...OPENING_DRUMS, ...battles].filter((at) => at < seconds).sort((a, b) => a - b);
}

/** Tiếng hô vang lên 0,3s sau khi vào cảnh (đợi cắt cảnh ổn định rồi mới hô, không giật). */
const SHOUT_BEAT_DELAY_SECONDS = 0.3;

/** Mốc giây tiếng hô xung trận — chỉ cảnh đạo diễn đánh dấu `shout`. */
export function shoutBeats(shots: Shot[], seconds: number): number[] {
  return shots.filter((s) => s.sfx.includes("shout")).map((s) => s.start + SHOUT_BEAT_DELAY_SECONDS).filter((at) => at < seconds);
}

export const COLD_OPEN_SECONDS = { min: 30, max: 45 } as const;
/** Mỗi cảnh trong phần mở đầu chỉ 1,5–2,5 giây — nhịp trailer. */
export const COLD_OPEN_SHOT_MAX = 2.5;
const COLD_OPEN_SHOT_MIN = 1.5;

/** Thang độ căng của cảnh, cao nhất là cảnh có giao chiến. */
const TENSION_BATTLE = 3;
const TENSION_SOUND = 2;
const TENSION_MAP = 1;
const TENSION_NONE = 0;

/** Cảnh càng căng càng được chọn trước: có giao chiến > có trống/tiếng hô > bản đồ hành quân > còn lại. */
export function tension(shot: Shot): number {
  if (shot.battles?.length) return TENSION_BATTLE;
  if (shot.sfx.some((s) => s === "drum" || s === "shout" || s === "horn")) return TENSION_SOUND;
  if (shot.kind === "map" || shot.kind === "terrain") return TENSION_MAP;
  return TENSION_NONE;
}

/**
 * Chọn các cảnh căng nhất cho phần mở đầu, cắt mỗi cảnh còn 1,5–2,5 giây, giữ thứ tự thời gian
 * và nối liền nhau từ giây 0. `from`/`to` giữ nguyên để biết cảnh gốc.
 */
export function coldOpenShots(shots: Shot[]): Shot[] {
  const needed = Math.ceil(COLD_OPEN_SECONDS.min / COLD_OPEN_SHOT_MAX);
  const most = Math.floor(COLD_OPEN_SECONDS.max / COLD_OPEN_SHOT_MIN);
  const count = Math.min(shots.length, Math.max(needed, Math.min(most, shots.filter((s) => tension(s) >= TENSION_SOUND).length || needed)));
  const chosen = [...shots]
    .map((shot, order) => ({ shot, order }))
    .sort((a, b) => tension(b.shot) - tension(a.shot) || a.order - b.order)
    .slice(0, count)
    .sort((a, b) => a.order - b.order)
    .map((x) => x.shot);
  // Chia đều tổng thời lượng cho các cảnh đã chọn, trong khoảng cho phép mỗi cảnh.
  const each = Math.min(COLD_OPEN_SHOT_MAX, Math.max(COLD_OPEN_SHOT_MIN, COLD_OPEN_SECONDS.min / chosen.length));
  return chosen.map((shot, i) => ({ ...shot, start: i * each, end: (i + 1) * each }));
}
