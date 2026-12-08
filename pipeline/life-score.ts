import { createHash } from "node:crypto";
import path from "node:path";
import type { EdlMusicSegment } from "@/lib/crew/edl";
import { ffmpeg, once } from "./ffmpeg";
import { musicVolume } from "./history-audio";
import type { AiTracksByMood } from "./music-tracks";

const LIFE_TRACKS = {
  calm: ["At Rest", "Fireflies and Stardust", "Touching Moments Four - Melody"],
  tension: ["Long Note Four", "Heart of Nowhere"],
  elegy: ["Sad Trio", "Heartbreaking", "Bittersweet"],
  hope: ["Lasting Hope", "Healing", "Touching Moments Two - Higher"],
};

const FALLBACK_LIFE_MOOD = "calm";

/** Bài của mood: bài AI đã duyệt nếu mood (mood lạ thì `calm`) có, không thì kho CC BY. */
function lifeTracksForMood(mood: string, aiTracksByMood?: AiTracksByMood): string[] {
  const known = (Object.hasOwn(LIFE_TRACKS, mood) ? mood : FALLBACK_LIFE_MOOD) as keyof typeof LIFE_TRACKS;
  const approved = aiTracksByMood?.[known];
  if (approved?.length) return approved;
  return LIFE_TRACKS[known].map((title) => path.resolve("pipeline/music/life", title + ".mp3"));
}

/** Chọn bài cho từng đoạn nhạc đã qua biên EDL: bài AI đã duyệt của mood trước, kho CC BY khi mood chưa có. */
export function lifeMusicPlan(music: readonly EdlMusicSegment[], seconds: number, aiTracksByMood?: AiTracksByMood) {
  const usedByMood = new Map<string, number>();
  return music.filter(({ from, to }) => to > from && from < seconds).map((segment) => {
    const tracks = lifeTracksForMood(segment.mood, aiTracksByMood);
    const used = usedByMood.get(segment.mood) ?? 0;
    usedByMood.set(segment.mood, used + 1);
    const file = tracks[used % tracks.length];
    return { ...segment, start: segment.from, end: Math.min(seconds, segment.to), file };
  });
}

/** Nhịp nhạc mở đầu chuyển từ câu thoại căng thẳng sang lời dẫn trầm. */
export function lifeOpeningMusic(seconds: number, accentSeconds = 3): EdlMusicSegment[] {
  const turn = Math.min(seconds, accentSeconds);
  const accent = { from: 0, to: turn, mood: "tension", gain: 0.32, swellAt: [Math.min(turn, 0.45)], dropAt: [] };
  const release = { from: turn, to: seconds, mood: "elegy", gain: 0.14, swellAt: [], dropAt: [] };
  return [accent, release].filter(({ from, to }) => to > from);
}

/** Câu thoại mở đầu dùng chung timeline; phần nhạc sau nhịp chuyển vẫn giữ quyết định của Editor. */
export function scoreLifeHook(music: EdlMusicSegment[], hookSeconds: number, seconds: number): EdlMusicSegment[] {
  if (hookSeconds <= 0) return music;
  const openingEnd = Math.min(seconds, hookSeconds + 3);
  const tail = music.filter(({ to }) => to > openingEnd).map((segment) => ({
    ...segment,
    from: Math.max(segment.from, openingEnd),
    swellAt: segment.swellAt.filter((at) => at >= openingEnd),
    dropAt: segment.dropAt.filter((at) => at >= openingEnd),
  }));
  return [...lifeOpeningMusic(openingEnd, hookSeconds), ...tail];
}

/** Đoạn ngắn hơn 1 frame âm thanh coi như sai số làm tròn; ffmpeg cũng không nhận số dạng mũ (2.7e-12). */
const MIN_CLIP_SECONDS = 0.001;
const sec = (value: number) => value.toFixed(3);

type LifeScore = { dir: string; music: readonly EdlMusicSegment[]; seconds: number; aiTracksByMood?: AiTracksByMood };

/** Nhạc nền dài đúng timeline, kể cả khi có khoảng trống ở hai đầu. */
export async function renderLifeScore({ dir, music, seconds, aiTracksByMood }: LifeScore): Promise<string | null> {
  const plan = lifeMusicPlan(music, seconds, aiTracksByMood);
  if (!plan.length) return null;
  const key = createHash("sha256").update(JSON.stringify({ plan, seconds })).digest("hex").slice(0, 20);
  const file = path.join(dir, `life-score-${key}.m4a`);
  const inputs: string[] = [];
  const filters: string[] = [];
  const clips: string[] = [];
  let cursor = 0;
  let musicInputs = 0;
  function appendSilence(length: number) {
    if (length < MIN_CLIP_SECONDS) return;
    const label = `[gap${clips.length}]`;
    filters.push(`anullsrc=r=44100:cl=mono:d=${sec(length)}${label}`);
    clips.push(label);
  }
  for (const [index, segment] of plan.entries()) {
    const length = segment.end - segment.start;
    if (length < MIN_CLIP_SECONDS) continue;
    appendSilence(segment.start - cursor);
    const input = musicInputs++;
    inputs.push("-stream_loop", "-1", "-i", segment.file);
    const fade = Math.min(2, length / 3);
    const fadeIn = segment.start === 0 && segment.mood === "tension" ? Math.min(fade, 0.08) : fade;
    const label = `[music${index}]`;
    filters.push(`[${input}:a]atrim=duration=${sec(length)},asetpts=PTS-STARTPTS,aformat=sample_rates=44100:channel_layouts=mono,afade=in:d=${sec(fadeIn)},afade=out:st=${sec(length - fade)}:d=${sec(fade)},${musicVolume(segment)}${label}`);
    clips.push(label);
    cursor = segment.end;
  }
  appendSilence(seconds - cursor);
  filters.push(`${clips.join("")}concat=n=${clips.length}:v=0:a=1[score]`);
  await once(file, (target) => ffmpeg([...inputs, "-filter_complex", filters.join(";"), "-map", "[score]", "-c:a", "aac", "-b:a", "96k", target]));
  return file;
}
