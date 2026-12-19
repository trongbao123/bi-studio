import { z } from "zod";
import { WEB_ARTIST_MESSAGE_MAX } from "@/lib/web-artist/constants/web-artist.constant";
import { WebArtistEventKind } from "@/lib/web-artist/enums/WebArtistEventKind.enum";
import { recordWebImageEvent } from "@/lib/web-artist/queue";
import { isSafeRenderFile } from "@/lib/web-artist/web-artist";

/** HTTP 422: sai schema. */
const STATUS_UNPROCESSABLE = 422;

/** Schema sự kiện extension báo về. */
const eventSchema = z.object({
  videoId: z.number().int().positive(),
  file: z.string().refine(isSafeRenderFile),
  kind: z.enum(WebArtistEventKind),
  message: z.string().max(WEB_ARTIST_MESSAGE_MAX),
});

/**
 * Nhận lỗi hoặc báo hết hạn mức của một mục vẽ từ extension.
 * @param request - JSON `{ videoId, file, kind, message }`
 * @returns `{ ok: true }` hoặc 422 khi sai schema
 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return Response.json({ error: `Body không phải JSON: ${reason}` }, { status: STATUS_UNPROCESSABLE });
  }

  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Sai định dạng sự kiện." }, { status: STATUS_UNPROCESSABLE });
  }

  await recordWebImageEvent(parsed.data);

  return Response.json({ ok: true });
}
