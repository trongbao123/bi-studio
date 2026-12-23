import { randomUUID } from "node:crypto";
import { toProviderJsonSchema } from "@/lib/ai/json-schema";
import { WEB_TEXT_SENTINEL, WEB_TEXT_TURN_ID_LENGTH } from "./constants/web-text.constant";
import type { WebTextStep } from "./web-text.types";

/** Câu trả lời đã bóc phong bì. */
export interface WebTextEnvelope {
  /** Mã lượt AI ghi lại. */
  code: unknown;
  /** Kết quả. */
  data: unknown;
}

/** Dấu gạch ngang trong UUID. */
const UUID_DASH = /-/g;

/**
 * @returns mã lượt ngẫu nhiên
 */
export function newTurnId(): string {
  const uuid = randomUUID().replace(UUID_DASH, "");

  return uuid.slice(0, WEB_TEXT_TURN_ID_LENGTH);
}

/**
 * Luật trả lời nằm cuối prompt và tả mã lượt bằng lời, để prompt vọng lại không bị nhận nhầm là câu trả lời.
 * @param turnId - mã lượt
 * @returns khối luật
 */
function answerRules(turnId: string): string {
  return [
    "ĐỊNH DẠNG TRẢ VỀ (bắt buộc): chỉ trả MỘT khối JSON, không lời dẫn trước hay sau.",
    `Đối tượng có đúng hai khoá, theo thứ tự: khoá bi_answer là chuỗi ${turnId} (mã lượt), khoá data là kết quả đúng JSON Schema đã cho.`,
    `${WEB_TEXT_SENTINEL} ${turnId}`,
  ].join("\n");
}

/** Bước và mã lượt để dựng prompt. */
interface TurnPrompt {
  /** Bước đang chờ. */
  step: WebTextStep;
  /** Mã lượt. */
  turnId: string;
}

/**
 * @param turn - bước và mã lượt
 * @returns prompt đầy đủ gửi trong chat mới
 */
export function composeTurnPrompt({ step, turnId }: TurnPrompt): string {
  const jsonSchema = toProviderJsonSchema(step.schema);
  const schemaText = JSON.stringify(jsonSchema);
  const rules = answerRules(turnId);

  return [step.system, `JSON Schema của khoá data:\n${schemaText}`, step.prompt, rules].join("\n\n");
}

/** Lỗi và mã lượt của lượt sửa. */
interface RepairPrompt {
  /** Lỗi của câu trả lời trước. */
  error: string;
  /** Mã lượt mới. */
  turnId: string;
}

/**
 * @param repair - lỗi và mã lượt mới
 * @returns câu yêu cầu sửa trong cùng khung chat
 */
export function composeRepairPrompt({ error, turnId }: RepairPrompt): string {
  const request = `Câu trả lời vừa rồi không dùng được: ${error}\nGửi lại TOÀN BỘ kết quả cho yêu cầu ở trên, đúng JSON Schema, với mã lượt mới.`;
  const rules = answerRules(turnId);

  return `${request}\n\n${rules}`;
}

/**
 * @param answer - nguyên văn câu trả lời
 * @returns phong bì, hoặc null khi không đọc được JSON có khoá data
 */
export function readEnvelope(answer: string): WebTextEnvelope | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(answer.trim());
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn("⚠ Trả lời web không phải JSON:", reason);

    return null;
  }

  const isEnvelope = typeof parsed === "object" && parsed !== null && "bi_answer" in parsed && "data" in parsed;
  if (!isEnvelope) {
    return null;
  }

  const { bi_answer: code, data } = parsed as { bi_answer: unknown; data: unknown };

  return { code, data };
}
