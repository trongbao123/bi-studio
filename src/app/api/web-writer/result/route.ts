import { z } from "zod";
import { ensurePromptPack } from "@/lib/prompts/store";
import { submitWebPart } from "@/lib/story/web-writer";

/** Mã HTTP khi câu trả lời của web AI không dùng được. */
const HTTP_UNPROCESSABLE = 422;

/** Thân request extension gửi về sau mỗi hồi. */
const partSchema = z.object({
  /** Chương đã nhận việc. */
  chapterId: z.number().int().positive(),
  /** Thứ tự lượt trả lời trong khung chat; thiếu = hồi đầu. */
  part: z.number().int().positive().default(1),
  /** Nguyên văn câu trả lời. */
  answer: z.string().min(1),
});

/**
 * Nhận một hồi extension lấy từ web AI; trả prompt hồi kế hoặc báo đã lưu và xếp dựng.
 * @param request - JSON `{ chapterId, part, answer }`
 * @returns bước kế tiếp, hoặc lỗi đọc truyện
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = partSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: "Thiếu chapterId hoặc answer." }, { status: HTTP_UNPROCESSABLE });
  }

  await ensurePromptPack();
  try {
    const reply = await submitWebPart(parsed.data);

    return Response.json(reply);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return Response.json({ error: message }, { status: HTTP_UNPROCESSABLE });
  }
}
