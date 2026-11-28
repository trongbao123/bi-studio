import type { FlowData } from "./model";

/** Bộ máy + giọng đã đọc thật: pipeline ghi `steps.tts.model` = "VieNeu · Thục Đoan" / "ivoi · …"; chưa ghi → Gemini + giọng của bộ. */
export function ttsUsed(d: Pick<FlowData, "series" | "video">): { engine: string; voice: string } {
  const model = d.video.progress?.steps.tts?.model ?? "";
  const [engine, voice] = model.split(" · ");
  if (engine && voice) return { engine, voice };
  // Chỉ có tên model (vd "gemini-3.8-flash-tts") → hiện nguyên văn, giọng của bộ.
  return { engine: model || "Gemini TTS", voice: d.series.ttsVoice };
}
