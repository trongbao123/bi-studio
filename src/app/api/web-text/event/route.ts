import { z } from "zod";
import { recordWebTextFailure } from "@/lib/web-text/queue";

const STATUS_UNPROCESSABLE = 422;
const MESSAGE_MAX_CHARS = 500;

const failureSchema = z.object({
  videoId: z.number().int().positive(),
  message: z.string().min(1),
  limit: z.boolean().default(false),
});

/**
 * @param request - JSON `{ videoId, message, limit }`
 * @returns `{ ok: true }` hoặc 422
 */
export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch((error: unknown) => {
    console.warn("⚠ Thân sự kiện việc chữ không phải JSON:", error);

    return null;
  });
  const parsed = failureSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Thiếu videoId hoặc message." }, { status: STATUS_UNPROCESSABLE });
  }

  const message = parsed.data.message.slice(0, MESSAGE_MAX_CHARS);
  const { videoId, limit } = parsed.data;
  await recordWebTextFailure({ videoId, message, limit });

  return Response.json({ ok: true });
}
