import type { z } from "zod";
import type { AiJobId } from "./jobs";

export interface TextRequest {
  system: string;
  prompt: string;
  /** Provider errors may echo private source material. */
  sensitivePrompt?: boolean;
  /** Stops generation and provider retries at the caller’s deadline. */
  signal?: AbortSignal;
  maxOutputTokens?: number;
  temperature?: number;
  /** "quality" cho văn truyện, "cheap" cho việc phụ (tóm tắt, prompt ảnh, metadata) — để dành quota model tốt. */
  tier?: "quality" | "cheap";
}

export interface JsonRequest<T> extends TextRequest {
  schema: z.ZodType<T>;
}

/** Yêu cầu qua `textProvider()`: `job` chọn chuỗi AI hiệu lực (xem `resolveJobChain`) và nhãn thống kê. */
export type RoutedTextRequest = TextRequest & { job: AiJobId };

export type RoutedJsonRequest<T> = JsonRequest<T> & { job: AiJobId };

/** Mọi nhà cung cấp LLM (và bộ định tuyến gộp chúng) đi qua interface này. */
export interface TextProvider {
  readonly name: string;
  /** Model trả lời lần gọi thành công gần nhất — màn flow hiện model thật đã chạy. */
  readonly lastModel?: string;
  generateText(req: TextRequest): Promise<string>;
  generateJson<T>(req: JsonRequest<T>): Promise<T>;
}

/** Bộ định tuyến gộp các nhà cung cấp; mọi lời gọi phải khai `job`. */
export interface RoutedTextProvider {
  readonly name: string;
  readonly lastModel?: string;
  generateText(req: RoutedTextRequest): Promise<string>;
  generateJson<T>(req: RoutedJsonRequest<T>): Promise<T>;
}
