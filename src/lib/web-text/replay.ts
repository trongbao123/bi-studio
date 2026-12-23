import type { RoutedJsonRequest, RoutedTextProvider } from "@/lib/ai/types";
import { videoMeta } from "../../../pipeline/prompts";
import { WEB_TEXT_MODEL } from "./constants/web-text.constant";
import type { WebTextReplay } from "./web-text.types";
import { WebTextPendingError } from "./web-text-pending-error";

/** Nguồn truyện và ngữ cảnh phát hành mà `videoMeta` nhận. */
export type WebTextMetadataSource = Parameters<typeof videoMeta>[0];

/**
 * Bộ AI giả đọc câu trả lời đã lưu theo thứ tự gọi; hết câu thì báo bước đang chờ.
 * @param answers - câu trả lời đã đạt khuôn
 * @returns bộ định tuyến giả
 */
function replayProvider(answers: readonly unknown[]): RoutedTextProvider {
  let index = 0;

  return {
    name: WEB_TEXT_MODEL,
    async generateText() {
      throw new Error("Phát lại metadata chỉ nhận lời gọi JSON.");
    },
    async generateJson<T>({ job, system, prompt, schema }: RoutedJsonRequest<T>): Promise<T> {
      if (index < answers.length) {
        const answer = answers[index];

        index += 1;

        return schema.parse(answer);
      }

      throw new WebTextPendingError({ index, job, system, prompt, schema });
    },
  };
}

/**
 * Chạy đúng luật sinh + kiểm + sửa của render trên các câu trả lời đã có.
 * @param source - truyện và ngữ cảnh phát hành
 * @param answers - câu trả lời đã lưu
 * @returns bước còn thiếu, hoặc metadata
 */
export async function replayMetadata(source: WebTextMetadataSource, answers: readonly unknown[]): Promise<WebTextReplay> {
  const ai = replayProvider(answers);
  try {
    const metadata = await videoMeta({ ...source, ai });

    return { result: metadata };
  } catch (error) {
    if (error instanceof WebTextPendingError) {
      return { step: error.step };
    }

    throw error;
  }
}
