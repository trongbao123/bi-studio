import { z } from "zod";
import { WebWriteEventKind } from "@/lib/story/enums/WebWriteEventKind.enum";
import { recordWebWriteEvent } from "@/lib/story/web-writer-log";

/** Độ dài tối đa tên web AI (gemini, chatgpt). */
const SITE_NAME_MAX_CHARS = 20;

/** Mã HTTP khi thân request sai. */
const HTTP_UNPROCESSABLE = 422;

/** Độ dài tối đa của lỗi extension gửi lên. */
const MESSAGE_MAX_CHARS = 500;

/** Thân request extension gửi khi một web AI hỏng. */
const failureSchema = z.object({
  /** Chương đang viết. */
  chapterId: z.number().int().positive(),
  /** Web AI vừa hỏng. */
  site: z.string().max(SITE_NAME_MAX_CHARS),
  /** Hồi đang viết khi hỏng. */
  part: z.number().int().positive().optional(),
  /** Lỗi extension thấy. */
  message: z.string().min(1),
});

/**
 * Extension báo một web AI hỏng (hết lượt, không thấy nút…) để trang theo dõi hiển thị.
 * @param request - JSON `{ chapterId, site, part, message }`
 * @returns `{ ok: true }`, hoặc lỗi khi thân request sai
 */
export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return Response.json({ error: `Thân request không phải JSON: ${reason}` }, { status: HTTP_UNPROCESSABLE });
  }

  const parsed = failureSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Thiếu chapterId, site hoặc message." }, { status: HTTP_UNPROCESSABLE });
  }

  const message = parsed.data.message.slice(0, MESSAGE_MAX_CHARS);
  await recordWebWriteEvent({ ...parsed.data, message, kind: WebWriteEventKind.SiteFailed });

  return Response.json({ ok: true });
}
