import { touchBrowserSeen } from "@/lib/browser-presence";
import { z } from "zod";
import { ensurePromptPack } from "@/lib/prompts/store";
import { WebWriteConflictError } from "@/lib/story/web-write-conflict-error";
import { WebWriteEventKind } from "@/lib/story/enums/WebWriteEventKind.enum";
import { submitWebPart } from "@/lib/story/web-writer";
import { recordWebWriteEvent } from "@/lib/story/web-writer-log";

/** Độ dài tối đa tên web AI (gemini, chatgpt). */
const SITE_NAME_MAX_CHARS = 20;

/** Mã HTTP khi câu trả lời của web AI không dùng được. */
const HTTP_UNPROCESSABLE = 422;

/** Mã HTTP khi chương không còn nhận truyện web (khoá viết lại, đã có truyện). */
const HTTP_CONFLICT = 409;

/** Thân request extension gửi về sau mỗi hồi. */
const partSchema = z.object({
  /** Chương đã nhận việc. */
  chapterId: z.number().int().positive(),
  /** Thứ tự lượt trả lời trong khung chat; thiếu = hồi đầu. */
  part: z.number().int().positive().default(1),
  /** Nguyên văn câu trả lời. */
  answer: z.string().min(1),
  /** Web AI đã viết hồi này. */
  site: z.string().max(SITE_NAME_MAX_CHARS).optional(),
});

/**
 * Nhận một hồi extension lấy từ web AI; trả prompt hồi kế hoặc báo đã lưu và xếp dựng.
 * @param request - JSON `{ chapterId, part, answer }`
 * @returns bước kế tiếp, hoặc lỗi đọc truyện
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

  const parsed = partSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Thiếu chapterId hoặc answer." }, { status: HTTP_UNPROCESSABLE });
  }

  await touchBrowserSeen(new Date());
  await ensurePromptPack();
  try {
    const reply = await submitWebPart(parsed.data);

    return Response.json(reply);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const { chapterId, part, site } = parsed.data;
    await recordWebWriteEvent({ chapterId, part, site, kind: WebWriteEventKind.PartRejected, message });
    if (error instanceof WebWriteConflictError) {
      return Response.json({ error: message, abandoned: true }, { status: HTTP_CONFLICT });
    }

    return Response.json({ error: message }, { status: HTTP_UNPROCESSABLE });
  }
}
