import { waitForStudioAi } from "@/lib/ai/studio-pause";
import { toProviderJsonSchema } from "./json-schema";
import { studioAiFetch } from "@/lib/ai/studio-fetch";
import { setTimeout as delay } from "node:timers/promises";
import OpenAI from "openai";
import { QuotaExhaustedError } from "./gemini";
import { extractJson } from "./cli";
import { recordUsage } from "./usage";
import type { JsonRequest, TextProvider, TextRequest } from "./types";

const BASE_URL = "https://openrouter.ai/api/v1";
/** Chờ tối đa bấy nhiêu giây khi bị giới hạn theo phút; lâu hơn thì nhường AI kế tiếp. */
export const MAX_MINUTE_WAIT_SECONDS = 10;
const DEFAULT_WAIT_SECONDS = 5;
const DEFAULT_MAX_OUTPUT_TOKENS = 16000;
const MS_PER_SECOND = 1000;

/** 429 hết lượt NGÀY của model free (OpenRouter ghi "free-models-per-day"). */
export function isDailyLimit(message: string): boolean {
  return /per-day|per day|daily/i.test(message);
}

/** Số giây chờ theo header retry-after; thiếu/sai thì dùng mặc định. */
export function retryAfterSeconds(headers: unknown): number {
  const raw = headers instanceof Headers ? headers.get("retry-after") : (headers as Record<string, string> | undefined)?.["retry-after"];
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : DEFAULT_WAIT_SECONDS;
}

/**
 * OpenRouter (OpenAI-compatible chat.completions) — mặc định Gemma 4 31B free, dự phòng viết truyện sau Claude.
 * 429 hết lượt ngày → QuotaExhaustedError; 429 theo phút → chờ retry-after (≤10s) thử đúng 1 lần,
 * vẫn lỗi thì ném lỗi thường để bộ định tuyến chuyển AI khác.
 */
export class OpenRouterProvider implements TextProvider {
  readonly name = "openrouter";
  lastModel?: string;
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
    client?: OpenAI,
    private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void> = (ms, signal) => delay(ms, undefined, { signal }),
  ) {
    this.client = client ?? new OpenAI({ apiKey, baseURL: BASE_URL, fetch: studioAiFetch });
  }

  private async request(req: TextRequest) {
    const maxTokens = req.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;

    await waitForStudioAi(req.signal);
    const parameters: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
      model: this.model,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.prompt },
      ],
      max_tokens: maxTokens,
      ...(req.temperature !== undefined && { temperature: req.temperature }),
    };
    const completion = this.client.chat.completions.create(parameters, { signal: req.signal });

    return completion;
  }

  private async call(req: TextRequest): Promise<string> {
    try {
      let res;
      try {
        res = await this.request(req);
      } catch (e) {
        if (!(e instanceof OpenAI.RateLimitError) || isDailyLimit(e.message)) throw e;
        const wait = retryAfterSeconds(e.headers);
        if (wait > MAX_MINUTE_WAIT_SECONDS) throw e;

        await this.sleep(wait * MS_PER_SECOND, req.signal);
        res = await this.request(req);
      }
      const text = res.choices[0]?.message?.content?.trim();
      if (!text) throw new Error(`${this.model} trả về rỗng (${res.choices[0]?.finish_reason ?? "không có choice"}).`);
      void recordUsage(this.model, false);
      this.lastModel = this.model;
      return text;
    } catch (e) {
      if (e instanceof OpenAI.RateLimitError && isDailyLimit(e.message)) {
        void recordUsage(this.model, true);
        throw new QuotaExhaustedError(`OpenRouter hết lượt free hôm nay: ${e.message}`);
      }
      throw e;
    }
  }

  generateText(req: TextRequest): Promise<string> {
    return this.call(req);
  }

  async generateJson<T>(req: JsonRequest<T>): Promise<T> {
    const schema = JSON.stringify(toProviderJsonSchema(req.schema));
    const raw = await this.call({ ...req, system: `${req.system}\n\nChỉ trả về MỘT JSON hợp lệ đúng JSON Schema sau, không kèm giải thích:\n${schema}` });
    return req.schema.parse(extractJson(raw));
  }
}
