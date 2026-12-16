import { LIFE_TTS_VOICE_FEMALE } from "@/lib/story/constants/life-voice.constant";
import { DEFAULT_NARRATORS } from "@/lib/tts/vieneu-voices";
import type { FlowData } from "./model";

type TtsSource = Pick<FlowData, "series" | "video">;

export type NarratorKind = "life" | "history" | null;

/** Thể loại quyết định người kể VieNeu: chuyện đời / lịch sử có người kể riêng, thể loại khác dùng người kể theo giọng cài đặt. */
export const narratorKindOf = (flags: { life: boolean; history: boolean }): NarratorKind => {
  if (flags.life) return "life";
  return flags.history ? "history" : null;
};

/** Người kể của video thuộc series Chuyện đời. */
// clean-scan-allow: vị trí khai báo duy nhất của phép so với thành viên "life" của NarratorKind
export const isLifeNarrator = (kind: NarratorKind): boolean => kind === "life";

/**
 * Bộ máy + giọng đã đọc thật ở lần render gần nhất: pipeline ghi `steps.tts.model` = "VieNeu · Thục Đoan" / "ivoi · …".
 * `rendered` = false khi chưa có dấu vết nào (chưa render hoặc video cũ) — giọng trả về khi đó chỉ là cài đặt của bộ, KHÔNG phải giọng đã đọc.
 */
export function ttsUsed(d: TtsSource): { engine: string; voice: string; rendered: boolean } {
  const model = d.video.progress?.steps.tts?.model ?? "";
  const [engine, voice] = model.split(" · ");
  if (engine && voice) return { engine, voice, rendered: true };
  // Chỉ có tên model (vd "gemini-3.8-flash-tts") → hiện nguyên văn, giọng của bộ.
  const planned = ttsPlanned(d);
  if (model) return { engine: model, voice: d.series.ttsVoice, rendered: true };
  return { engine: planned.engine, voice: planned.voice, rendered: false };
}

/** Giọng sẽ đọc ở lần render sau theo cài đặt hiện tại của bộ. Chuyện đời chọn nam/nữ theo từng chương nên liệt kê cả hai. */
export function ttsPlanned(d: Pick<FlowData, "series">): { engine: string; voice: string } {
  const { narratorKind, narrators, ttsVoice } = d.series;
  if (narratorKind === "history") return { engine: "VieNeu", voice: narrators.history ?? DEFAULT_NARRATORS.history };
  if (narratorKind === "life") {
    return { engine: "VieNeu", voice: `${narrators.male ?? DEFAULT_NARRATORS.male} (nam) · ${narrators.female ?? DEFAULT_NARRATORS.female} (nữ)` };
  }
  const slot = ttsVoice === LIFE_TTS_VOICE_FEMALE ? "female" : "male";
  return { engine: "VieNeu", voice: narrators[slot] ?? DEFAULT_NARRATORS[slot] };
}
