import { z } from "zod";

/** Giá trị lớn nhất của số nguyên an toàn trong JS; zod `.int()` tự sinh ±giá trị này làm cận. */
const SAFE_INTEGER_BOUND = Number.MAX_SAFE_INTEGER;

/** Khoá cận số của JSON Schema mà zod tự sinh cho `.int()`. */
const BOUND_KEYS = ["minimum", "maximum"] as const;

/** Bỏ cận safe-integer tự sinh (provider như Codex từ chối) khỏi một nút schema, giữ cận do người viết schema đặt. */
function stripSafeIntegerBounds(node: Record<string, unknown>): void {
  for (const key of BOUND_KEYS) {
    const bound = node[key];
    if (typeof bound === "number" && Math.abs(bound) === SAFE_INTEGER_BOUND) {
      delete node[key];
    }
  }
}

/** Đi qua mọi nhánh lồng nhau của schema và chuẩn hoá từng nút object. */
function normalizeNode(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach(normalizeNode);
    return;
  }

  if (node === null || typeof node !== "object") {
    return;
  }

  const record = node as Record<string, unknown>;
  stripSafeIntegerBounds(record);
  Object.values(record).forEach(normalizeNode);
}

/** JSON Schema gửi provider AI: như `z.toJSONSchema` nhưng không còn cận safe-integer tự sinh từ `.int()`. */
export function toProviderJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
  normalizeNode(jsonSchema);

  return jsonSchema;
}
