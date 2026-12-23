// https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
import { NEWS_MAX_BYTES, NEWS_MAX_REDIRECTS, NEWS_TIMEOUT_MS } from "@/lib/football/constants/news.constant";
import { isAllowedNewsUrl } from "@/lib/football/feed";

const REDIRECT_FIRST = 300;
const REDIRECT_END = 400;

function readCappedText({ reply, maxBytes }: { reply: Response; maxBytes: number }): Promise<string> {
  let size = 0;
  const cap = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > maxBytes) {
        throw new Error("Phản hồi quá lớn");
      }

      controller.enqueue(chunk);
    },
  });
  const capped = reply.body?.pipeThrough(cap);

  return new Response(capped).text();
}

function redirectTarget(reply: Response): string | null {
  const redirecting = reply.status >= REDIRECT_FIRST && reply.status < REDIRECT_END;

  return redirecting ? reply.headers.get("location") : null;
}

async function fetchAllowed({ url, fetchImpl }: { url: string; fetchImpl: typeof fetch }): Promise<Response> {
  if (!isAllowedNewsUrl(url)) {
    const host = URL.parse(url)?.hostname ?? "?";
    throw new Error(`Địa chỉ không được phép: ${host}`);
  }
  const signal = AbortSignal.timeout(NEWS_TIMEOUT_MS);

  return fetchImpl(url, { redirect: "manual", signal });
}

/** Tải chữ từ URL cho phép, tự đi từng bước chuyển hướng để kiểm mỗi đích. */
export async function fetchNewsText({ url, fetchImpl = fetch, maxBytes = NEWS_MAX_BYTES }: { url: string; fetchImpl?: typeof fetch; maxBytes?: number }): Promise<string> {
  let target = url;
  for (let hop = 0; hop <= NEWS_MAX_REDIRECTS; hop += 1) {
    const reply = await fetchAllowed({ url: target, fetchImpl });
    const location = redirectTarget(reply);
    if (location === null) {
      if (!reply.ok) {
        throw new Error(`HTTP ${reply.status}`);
      }

      return readCappedText({ reply, maxBytes });
    }
    target = new URL(location, target).href;
  }

  throw new Error("Quá nhiều lần chuyển hướng");
}
