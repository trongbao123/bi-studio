import { LIFE_NARRATOR_PORTRAIT } from "@/lib/story/constants/visual-format.constant";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import type { RadioScene } from "./enums/RadioScene.enum";
import type { RecordedNarration } from "./recorded-narration";
import type { Cue } from "./text";
import {
  DEFAULT_SCENERY, MAX_RADIO_SEGMENT_SECONDS, RADIO_SCENERY, RADIO_SEGMENT_SECONDS,
} from "./constants/radio-assets.constant";

const PORTRAIT_PERSON: Record<RecordedNarration["narrator"]["gender"], string> = { female: "woman", male: "man" };

/** Truyện đang dựng: chỉ quyết định nền, không quyết định người dẫn chuyện trong ảnh. */
export type RadioStoryContext = {
  /** Lời kể gốc, làm hạt chọn clip nền stock. */
  story: string;
};

/**
 * Ảnh người dẫn chuyện là một vai cố định (ông trung niên), không ghép giới/tuổi/ngoại hình nhân vật chính.
 * @param recordedNarrator - người kể thật của bản thu; có thì vẽ người này thay vai cố định
 * @returns prompt chân dung cho khung radio
 */
export function radioPortraitPrompt(recordedNarrator?: RecordedNarration["narrator"]): string {
  const narrator = recordedNarrator ? recordedPortrait(recordedNarrator) : LIFE_NARRATOR_PORTRAIT;

  return promptText(PipelinePromptKey.ImageRadioPortrait, { narrator, look: "" });
}

function recordedPortrait({ gender, age }: RecordedNarration["narrator"]): string {
  return `a Vietnamese ${PORTRAIT_PERSON[gender]} around ${age} years old`;
}

/** Cùng địa điểm dùng nền riêng; một ảnh phủ nhiều địa điểm dùng bối cảnh phòng thu. */
export function radioSceneryPrompt(missingQueries: ReadonlySet<string>): string {
  const [firstQuery] = missingQueries;
  const setting = missingQueries.size === 1 ? firstQuery : promptText(PipelinePromptKey.ImageRadioStudioSetting);

  return promptText(PipelinePromptKey.ImageRadioScenery, { setting });
}

/** Khoảng lời kể và từ khoá nền tương ứng. */
export type RadioSegment = {
  /** Thời lượng phủ lời đọc. */
  seconds: number;
  /** Cụm tìm stock, không gửi nguyên văn lời kể ra ngoài. */
  query: string;
  /** Mã bối cảnh cố định trong manifest. */
  scene: RadioScene;
};

/** Cue gốc sắp xếp theo thời điểm phát. */
type RadioTimeline = {
  /** Độ dài lời đọc đã đo, tính bằng giây. */
  seconds: number;
  /** Chữ có timestamp từ bản giọng này. */
  cues: readonly Cue[];
};

/** Chọn địa điểm được nhắc nhiều nhất. Giữ thứ tự danh mục khi hoà điểm. */
function sceneryForText(text: string) {
  const scores = RADIO_SCENERY.map((scenery) => ({ scenery, mentions: text.match(scenery.words)?.length ?? 0 }));
  const defaultScenery = { scenery: DEFAULT_SCENERY, mentions: 0 };
  const chosen = scores.reduce((best, next) => next.mentions > best.mentions ? next : best, defaultScenery);

  return chosen.scenery;
}

/** Chia đều thời lượng, chọn bối cảnh bằng cue giao với từng khoảng. */
export function planRadioSegments(timeline: RadioTimeline): RadioSegment[] {
  const targetCount = Math.round(timeline.seconds / RADIO_SEGMENT_SECONDS);
  const minCount = Math.ceil(timeline.seconds / MAX_RADIO_SEGMENT_SECONDS);
  const count = Math.max(1, targetCount, minCount);
  const segments: RadioSegment[] = [];
  let cueIndex = 0;
  for (let index = 0; index < count; index++) {
    const start = index * timeline.seconds / count;
    const end = (index + 1) * timeline.seconds / count;
    while (cueIndex < timeline.cues.length && timeline.cues[cueIndex].end <= start) {
      cueIndex++;
    }
    const window: string[] = [];
    for (let cursor = cueIndex; cursor < timeline.cues.length && timeline.cues[cursor].start < end; cursor++) {
      window.push(timeline.cues[cursor].text);
    }
    const text = window.join(" ").normalize();
    const { query, scene } = sceneryForText(text);
    segments.push({ seconds: end - start, query, scene });
  }

  return segments;
}
