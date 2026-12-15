import { radioSpeechWordLimit, validateRadioSpeech } from "./speech";
import { textProvider } from "@/lib/ai";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { loadPromptPack, promptText } from "@/lib/prompts/store";

/** Ngân sách trả lời cho một câu kể. */
const SUGGESTION_TOKEN_LIMIT = 512;

/** Gửi duy nhất câu đã chọn qua tuyến sửa kịch bản của studio. */
export async function suggestRadioSpeech(speech: string, seconds: number) {
  await loadPromptPack();
  const system = `${promptText(StoryPromptKey.RadioLineEditor)}\nGiữ câu trong khung ${seconds} giây, tối đa ${radioSpeechWordLimit(seconds)} chữ.`;
  const provider = textProvider();
  const suggestion = await provider.generateText({
    system, prompt: speech, sensitivePrompt: true, job: "script-doctor", maxOutputTokens: SUGGESTION_TOKEN_LIMIT,
  });

  const line = suggestion.trim();

  validateRadioSpeech(line, seconds);

  return line;
}
