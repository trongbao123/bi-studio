import type { AiJobId } from "@/lib/ai/jobs";
import type { RoutedJsonRequest, RoutedTextProvider } from "@/lib/ai/types";
import type { AiPermit } from "./football-script-gate";

const WRITER_JOB: AiJobId = "writer"; // clean-scan-allow: AiJobId là union khoá của AI_JOBS, chưa có enum

interface FallbackInput extends Pick<AiPermit, "authorize"> {
  ai: RoutedTextProvider;
}

/**
 * Bọc AI của bản tin: việc biên tập hoặc soát hỏng ở mọi AI trong chuỗi của nó thì hỏi lại đúng một lần bằng chuỗi của việc
 * viết, vốn có thêm hãng khác. Đã huỷ hoặc mất quyền thì không hỏi lại.
 */
export function withWriterFallback({ ai, authorize }: FallbackInput): RoutedTextProvider {
  const generateJson = async <T>(request: RoutedJsonRequest<T>): Promise<T> => {
    try {
      return await ai.generateJson(request);
    } catch (error) {
      request.signal?.throwIfAborted();
      if (request.job === WRITER_JOB) {
        throw error;
      }

      console.warn(`⚠ ${request.job} hết đường, hỏi lại bằng chuỗi của việc viết.`);
      await authorize();

      return ai.generateJson({ ...request, job: WRITER_JOB });
    }
  };

  const wrapped: RoutedTextProvider = {
    name: ai.name,
    get lastModel() {
      return ai.lastModel;
    },
    generateText: (request) => ai.generateText(request),
    generateJson,
  };

  return wrapped;
}
