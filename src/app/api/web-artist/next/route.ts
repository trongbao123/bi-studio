import { claimNextWebImage, dispatchReadyWebArt } from "@/lib/web-artist/queue";

/** HTTP 500: lỗi máy chủ. */
const STATUS_SERVER_ERROR = 500;

/**
 * Giao cho extension mục vẽ kế tiếp (giữ lease); thử dispatch cho video đã đủ ảnh mà chưa dispatch được.
 * @returns `{ job, waiting, retryAfterMs }`: job null và waiting 0 là hết việc thật, waiting > 0 là còn mục đang bị giữ chỗ
 */
export async function POST(): Promise<Response> {
  try {
    await dispatchReadyWebArt();
    const claim = await claimNextWebImage();

    return Response.json(claim);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return Response.json({ error: reason }, { status: STATUS_SERVER_ERROR });
  }
}
