import { touchBrowserSeen } from "@/lib/browser-presence";
import { z } from "zod";
import { ensurePromptPack } from "@/lib/prompts/store";
import { submitWebText } from "@/lib/web-text/queue";
import { WebTextConflictError } from "@/lib/web-text/web-text-conflict-error";

const STATUS_CONFLICT = 409;
const STATUS_UNPROCESSABLE = 422;
const STATUS_SERVER_ERROR = 500;

const submissionSchema = z.object({
  videoId: z.number().int().positive(),
  turnId: z.string().min(1),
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
    await touchBrowserSeen(new Date());
    await ensurePromptPack();
    const reply = await submitWebText({ ...parsed.data });

    return Response.json(reply);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof WebTextConflictError) {
      return Response.json({ error: message, abandoned: true }, { status: STATUS_CONFLICT });
    }

    return Response.json({ error: message }, { status: STATUS_SERVER_ERROR });
  }
}
