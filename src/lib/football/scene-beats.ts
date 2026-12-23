import { DATA_MIN_SECONDS, SCENE_MIN_SECONDS, SCENE_TAIL_SECONDS } from "./constants/scene.constant";
import type { SegmentPart } from "./scene-content";
import type { SceneCue } from "./scene-input";

/** Khúc lời đọc kèm dấu cho biết có dữ kiện phải lên hình đúng lúc. */
export interface Beat extends SegmentPart {
  /** Câu nêu số, ngày, thứ hạng, câu trích hay một cặp đấu. */
  hasData: boolean;
}

interface Window {
  cues: SceneCue[];
  start: number;
  end: number;
}

interface Spread extends Window {
  sentences: string[];
}

function wordCount(text: string): number {
  const words = text.split(/\s+/).filter(Boolean);

  return words.length;
}

const totalWords = (texts: string[]) => texts.reduce((sum, text) => sum + wordCount(text), 0);

function secondAtWord({ offset, cues, end }: { offset: number; cues: SceneCue[]; end: number }): number {
  let passed = 0;
  for (const cue of cues) {
    const count = wordCount(cue.text);
    if (offset < passed + count) {
      const share = (offset - passed) / count;

      return cue.start + share * (cue.end - cue.start);
    }

    passed += count;
  }

  return end;
}

/** Mốc đọc của từng câu trong một đoạn, theo phụ đề. */
export function sentenceBeats({ sentences, cues, start, end }: Spread): SegmentPart[] {
  const spoken = cues.map((cue) => cue.text);
  const spokenWords = totalWords(spoken);
  const scriptWords = totalWords(sentences);
  const scale = scriptWords > 0 ? spokenWords / scriptWords : 0;
  const clamp = (second: number) => Math.min(end, Math.max(start, second));
  const starts = [start];
  let words = 0;
  for (const sentence of sentences.slice(0, -1)) {
    words += wordCount(sentence);
    const offset = words * scale;
    const second = secondAtWord({ offset, cues, end });
    starts.push(clamp(second));
  }

  const ends = [...starts.slice(1), end];

  return sentences.map((text, at) => ({ text, start: starts[at], end: ends[at] }));
}

function joined({ first, next }: { first: Beat; next: Beat }): Beat {
  const text = `${first.text} ${next.text}`.trim();
  const hasData = first.hasData || next.hasData;

  return { start: first.start, end: next.end, text, hasData };
}

function opensScene({ current, next }: { current: Beat; next: Beat }): boolean {
  const shown = current.end - current.start;
  const spoken = next.end - next.start;
  const leavesData = current.hasData && spoken >= DATA_MIN_SECONDS && shown >= DATA_MIN_SECONDS;
  const bringsData = next.hasData && shown >= DATA_MIN_SECONDS;

  if (shown >= SCENE_MIN_SECONDS) {
    return true;
  }

  return bringsData || leavesData;
}

function withTailJoined(scenes: Beat[]): Beat[] {
  const last = scenes.at(-1);
  const previous = scenes.at(-2);
  if (!last || !previous) {
    return scenes;
  }

  const stands = last.hasData || last.end - last.start >= SCENE_TAIL_SECONDS;
  if (stands) {
    return scenes;
  }

  const tail = joined({ first: previous, next: last });

  return [...scenes.slice(0, -2), tail];
}

/** Gộp các câu ngắn thành cảnh; câu có dữ kiện mở cảnh đúng lúc nó được đọc. */
export function sceneBeats(beats: Beat[]): Beat[] {
  const scenes: Beat[] = [];
  for (const next of beats) {
    const current = scenes.at(-1);
    const fresh = !current || opensScene({ current, next });
    if (fresh) {
      scenes.push(next);
    } else {
      scenes[scenes.length - 1] = joined({ first: current, next });
    }
  }

  return withTailJoined(scenes);
}
