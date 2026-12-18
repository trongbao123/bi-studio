import { z } from "zod";
import { ensurePromptPack } from "@/lib/prompts/store";
import { submitWebWrite } from "@/lib/story/web-writer";

/** Mã HTTP khi câu trả lời của web AI không dùng được. */
const HTTP_UNPROCESSABLE = 422;

/** Thân request extension gửi về. */
const resultSchema = z.object({
  /** Chương đã nhận việc. */
  chapterId: z.number().int().positive(),
  /** Nguyên văn câu trả lời. */
  answer: z.string().min(1),
});

/**
 * Nhận truyện extension lấy từ web AI, lưu và xếp dựng.
 * @param request - JSON `{ chapterId, answer }`
 * @returns id video, hoặc lỗi đọc truyện
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = resultSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: "Thiếu chapterId hoặc answer." }, { status: HTTP_UNPROCESSABLE });
  }

  await ensurePromptPack();
  try {
    const videoId = await submitWebWrite(parsed.data);

    return Response.json({ videoId });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    return Response.json({ error: message }, { status: HTTP_UNPROCESSABLE });
  }
}
