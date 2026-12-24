import { touchBrowserSeen } from "@/lib/browser-presence";
import { WEB_ARTIST_RETRY_AFTER_MS } from "@/lib/web-artist/constants/web-artist.constant";
import { claimNextWebImage, dispatchReadyWebArt } from "@/lib/web-artist/queue";
import { isWebArtistPrimary } from "@/lib/web-artist/routing";

/** HTTP 500: lỗi máy chủ. */
const STATUS_SERVER_ERROR = 500;

/** Trả lời "hết việc" khi web không đứng đầu cài đặt AI vẽ. */
const IDLE_CLAIM = { job: null, waiting: 0, retryAfterMs: WEB_ARTIST_RETRY_AFTER_MS };

/**
 * Giao cho extension mục vẽ kế tiếp (giữ lease); thử dispatch cho video đã đủ ảnh mà chưa dispatch được.
 * Web không đứng đầu cài đặt AI vẽ thì không giao mục (máy vẽ bằng AI khác), trả như hết việc.
 * @returns `{ job, waiting, retryAfterMs }`: job null và waiting 0 là hết việc thật, waiting > 0 là còn mục đang bị giữ chỗ
 */
export async function POST(): Promise<Response> {
  try {
    await touchBrowserSeen(new Date());
    await dispatchReadyWebArt();
    const isPrimary = await isWebArtistPrimary();
    const claim = isPrimary ? await claimNextWebImage() : IDLE_CLAIM;

    return Response.json(claim);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return Response.json({ error: reason }, { status: STATUS_SERVER_ERROR });
  }
}
