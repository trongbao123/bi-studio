import { waitForStudioAi } from "@/lib/ai/studio-pause";
import { toProviderJsonSchema } from "./json-schema";
import { studioAiFetch } from "@/lib/ai/studio-fetch";
import OpenAI from "openai";
import { QuotaExhaustedError } from "./gemini";
import { recordUsage } from "./usage";
import type { JsonRequest, TextProvider, TextRequest } from "./types";

/** Default ceiling for a Responses API story request. */
const DEFAULT_MAX_OUTPUT_TOKENS = 16000;

/**
 * ChatGPT qua OpenAI Responses API. Không gửi temperature: các model suy luận (GPT-5…) từ chối tham số này.
 * Hết tiền/hết quota (429 insufficient_quota) → QuotaExhaustedError để bộ định tuyến chuyển AI khác.
 */
export class OpenAIProvider implements TextProvider {
  readonly name = "openai";
  lastModel?: string;
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new OpenAI({ apiKey, fetch: studioAiFetch });
  }

  private async call(req: TextRequest, format?: { type: "json_schema"; name: string; schema: Record<string, unknown>; strict: false }) {
    const effort = req.tier === "cheap" ? "low" : "medium";
    const maxTokens = req.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;

    await waitForStudioAi(req.signal);
    try {
      const parameters: OpenAI.Responses.ResponseCreateParamsNonStreaming = {
        model: this.model,
        instructions: req.system,
        input: req.prompt,
        max_output_tokens: maxTokens,
        reasoning: { effort },
        ...(format && { text: { format } }),
      };
      const generatedResponse = await this.client.responses.create(parameters, { signal: req.signal });
      const text = generatedResponse.output_text?.trim();
      if (!text) throw new Error(`${this.model} trả về rỗng (${generatedResponse.status}).`);
      void recordUsage(this.model, false);
      this.lastModel = this.model;
      return text;
    } catch (e) {
      if (e instanceof OpenAI.RateLimitError && /insufficient_quota|quota/i.test(e.message)) {
        void recordUsage(this.model, true);
        throw new QuotaExhaustedError(`OpenAI hết hạn mức/tiền: ${e.message}`);
      }
      throw e;
    }
  }

  generateText(req: TextRequest): Promise<string> {
    return this.call(req);
  }

  async generateJson<T>(req: JsonRequest<T>): Promise<T> {
    const schema = toProviderJsonSchema(req.schema);
    const raw = await this.call(req, { type: "json_schema", name: "output", schema, strict: false });
    return req.schema.parse(JSON.parse(raw));
  }
}
