// https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
import { setTimeout } from "node:timers/promises";
import { NEWS_MAX_BYTES, NEWS_MAX_REDIRECTS, NEWS_TIMEOUT_MS, RETRY_DELAY_MAX_MS, RETRY_DELAY_MS } from "@/lib/football/constants/news.constant";
import { isAllowedNewsUrl } from "@/lib/football/feed";

const MS_PER_SECOND = 1000;
const TOO_MANY_REQUESTS = 429;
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

function retryDelay(reply: Response): number {
  const header = reply.headers.get("retry-after");
  const seconds = Number(header ?? Number.NaN);
  const wanted = Number.isFinite(seconds) ? seconds * MS_PER_SECOND : RETRY_DELAY_MS;

  return Math.min(wanted, RETRY_DELAY_MAX_MS);
}

async function fetchAllowed({ url, fetchImpl }: { url: string; fetchImpl: typeof fetch }): Promise<Response> {
  if (!isAllowedNewsUrl(url)) {
    const host = URL.parse(url)?.hostname ?? "?";
    throw new Error(`Địa chỉ không được phép: ${host}`);
  }
  const request = () => fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(NEWS_TIMEOUT_MS) });
  const reply = await request();
  if (reply.status !== TOO_MANY_REQUESTS) {
    return reply;
  }

  await setTimeout(retryDelay(reply));

  return request();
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
