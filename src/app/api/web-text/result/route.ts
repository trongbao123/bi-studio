import { z } from "zod";
import { ensurePromptPack } from "@/lib/prompts/store";
import { submitWebText } from "@/lib/web-text/queue";
import { WebTextConflictError } from "@/lib/web-text/web-text-conflict-error";

/** HTTP 409: lượt cũ, extension bỏ việc. */
const STATUS_CONFLICT = 409;
/** HTTP 422: sai thân request. */
const STATUS_UNPROCESSABLE = 422;
/** HTTP 500: lỗi máy chủ, extension gửi lại. */
const STATUS_SERVER_ERROR = 500;

/** Thân request extension gửi sau mỗi lượt. */
const submissionSchema = z.object({
  /** Video. */
  videoId: z.number().int().positive(),
  /** Mã lượt. */
  turnId: z.string().min(1),
  /** Nguyên văn câu trả lời. */
  answer: z.string().min(1),
});

/**
 * @param request - JSON `{ videoId, turnId, answer }`
 * @returns bước kế, 409 khi lượt cũ, 422 khi sai thân
 */
export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch((error: unknown) => {
    console.warn("⚠ Thân request việc chữ không phải JSON:", error);

    return null;
  });
  const parsed = submissionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Thiếu videoId, turnId hoặc answer." }, { status: STATUS_UNPROCESSABLE });
  }

  try {
    await ensurePromptPack();
    const reply = await submitWebText(parsed.data);

    return Response.json(reply);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof WebTextConflictError) {
      return Response.json({ error: message, abandoned: true }, { status: STATUS_CONFLICT });
    }

    return Response.json({ error: message }, { status: STATUS_SERVER_ERROR });
  }
}
