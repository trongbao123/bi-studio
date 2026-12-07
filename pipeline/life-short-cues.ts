// Dựng lại phụ đề theo dòng thời gian long.mp4 cho video chuyện đời cũ (chưa lưu exportCaptions / edl_source).
// long.mp4 cũ = [mở đầu ngắn] + [thân là toàn bộ lời đọc narration.m4a], nên mọi mốc thân chỉ lệch một hằng số.
import { cuesForChunk, sentences, type Cue } from "./text";

/** Mở đầu cũ khoảng 60 giây; ngoài khoảng này là bản dựng khác giả định (có outro, cắt ghép…) nên bỏ. */
export const LEGACY_OFFSET_MAX_SECONDS = 120;
/** Mốc cuối của cảnh phải khớp độ dài narration; lệch hơn thế là lời đọc/cảnh không cùng một bản. */
const SCENE_END_TOLERANCE_SECONDS = 3;
/** Độ dài tối đa mỗi dòng phụ đề video dài (như `narrate`). */
const CUE_CHARS = 70;
/** Làm tròn độ dài container (mili giây) có thể làm độ lệch âm nhẹ; coi là 0. */
const ROUNDING_TOLERANCE_SECONDS = 0.1;

export interface LegacyScene {
  end: number;
  text: string;
}

export interface BodyOffsetInput {
  longSeconds: number;
  narrationSeconds: number;
  lastSceneEnd: number;
}

export type BodyOffset = { ok: true; seconds: number } | { ok: false; reason: string };

/** Độ lệch thân = độ dài long.mp4 − độ dài narration; kiểm hợp lý trước khi tin. */
export function measureBodyOffset({ longSeconds, narrationSeconds, lastSceneEnd }: BodyOffsetInput): BodyOffset {
  if (![longSeconds, narrationSeconds, lastSceneEnd].every((seconds) => Number.isFinite(seconds) && seconds > 0)) {
    return { ok: false, reason: "thiếu độ dài long/narration/cảnh" };
  }
  if (Math.abs(narrationSeconds - lastSceneEnd) > SCENE_END_TOLERANCE_SECONDS) {
    return { ok: false, reason: `narration ${narrationSeconds.toFixed(1)}s lệch cảnh cuối ${lastSceneEnd.toFixed(1)}s` };
  }
  const measured = longSeconds - narrationSeconds;
  if (measured < -ROUNDING_TOLERANCE_SECONDS || measured > LEGACY_OFFSET_MAX_SECONDS) {
    return { ok: false, reason: `độ lệch ${measured.toFixed(1)}s ngoài khoảng 0–${LEGACY_OFFSET_MAX_SECONDS}s` };
  }
  return { ok: true, seconds: Math.max(0, measured) };
}

export interface LegacyCuesInput {
  scenes: LegacyScene[];
  /** Giữa các khoảng lặng của narration (giây, theo narration, chưa cộng độ lệch). */
  pauses: number[];
  offset: number;
}

/** Cảnh liền nhau có thể cùng chứa câu ở ranh giới; bỏ câu lặp đầu cảnh. */
function sceneSentences(text: string, previousSentence: string | undefined): string[] {
  const found = sentences(text);
  return found[0] !== undefined && found[0] === previousSentence ? found.slice(1) : found;
}

/** Câu của từng cảnh, mốc hết câu kéo về khoảng lặng thật trong cảnh, rồi cộng độ lệch sang dòng thời gian long.mp4. */
export function legacyCues({ scenes, pauses, offset }: LegacyCuesInput): Cue[] {
  const cues: Cue[] = [];
  let sceneStart = 0;
  let previousSentence: string | undefined;
  for (const scene of scenes) {
    const span = scene.end - sceneStart;
    const spoken = sceneSentences(scene.text, previousSentence);
    if (span > 0 && spoken.length) {
      const sceneStartValue = sceneStart;
      const inside = pauses.filter((pause) => pause > sceneStartValue && pause < scene.end).map((pause) => pause - sceneStartValue);
      for (const cue of cuesForChunk(spoken, sceneStart, span, CUE_CHARS, inside)) {
        cues.push({ ...cue, start: cue.start + offset, end: cue.end + offset });
      }
      previousSentence = spoken.at(-1);
    }
    sceneStart = scene.end;
  }
  return cues;
}
