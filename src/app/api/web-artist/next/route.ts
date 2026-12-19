import { claimNextWebImage } from "@/lib/web-artist/queue";

/** HTTP 500: lỗi máy chủ. */
const STATUS_SERVER_ERROR = 500;

/**
 * Giao cho extension mục vẽ kế tiếp (giữ lease 10 phút); hết việc thì `job: null`.
 * @returns `{ job }`
 */
export async function POST(): Promise<Response> {
  try {
    const job = await claimNextWebImage();

    return Response.json({ job });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return Response.json({ error: reason }, { status: STATUS_SERVER_ERROR });
  }
}
