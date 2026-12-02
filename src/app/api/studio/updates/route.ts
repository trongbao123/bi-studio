import { formatSse } from "@/lib/live/events";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { parseStudioTaskId } from "@/lib/studio/task-state";
import { studioFingerprint, type StudioScope } from "@/lib/studio/telemetry";

export const maxDuration = 60; // clean-scan-allow: Next.js route segment export must be local.
const SESSION_MS = 50_000;
const POLL_MS = 8_000;
const RETRY_MS = 4_000;
const encoder = new TextEncoder();

function scopeOf(request: Request): StudioScope | null {
  const params = new URL(request.url).searchParams;
  const view = params.get("view");
  const task = params.get("task");
  const before = params.get("before");
  if ((view === "monitor" || view === "workforce") && task === null && before === null) return { view };
  if (view !== "tasks") return null;

  const taskId = parseStudioTaskId(task);
  const beforeJobId = parseStudioTaskId(before);
  if ((task !== null && taskId === undefined) || (before !== null && beforeJobId === undefined)) return null;
  return { view, taskId, ...(beforeJobId === undefined ? {} : { beforeJobId }) };
}

/** Stream changes for only the active Studio page, with cancellation on disconnect. */
export async function GET(request: Request) {
  if (!(await isStudioAuthorized())) return new Response("Cần đăng nhập", { status: 401 });
  const requestedScope = scopeOf(request);
  if (!requestedScope) return new Response("Phạm vi không hợp lệ", { status: 400 });
  const scope: StudioScope = requestedScope;

  const { signal } = request;
  let stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let lastFingerprint: string | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let closed = false;
      const closeAt = Date.now() + SESSION_MS;
      const send = (chunk: string) => controller.enqueue(encoder.encode(chunk));
      function finish(closeStream: boolean) {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        if (closeStream) controller.close();
      }

      function abort() {
        finish(true);
      }

      async function poll() {
        if (closed) return;
        if (Date.now() >= closeAt) {
          finish(true);
          return;
        }
        try {
          const fingerprint = await studioFingerprint(scope);
          if (closed) return;
          if (fingerprint !== lastFingerprint) {
            lastFingerprint = fingerprint;
            send(formatSse("snapshot", JSON.stringify(fingerprint)));
          } else {
            send(": ping\n\n");
          }
        } catch {
          if (closed) return;
          lastFingerprint = undefined;
          send(formatSse("unavailable", "{}"));
        }
        timer = setTimeout(poll, POLL_MS);
      }

      stop = () => finish(false);
      if (signal.aborted) {
        abort();
        return;
      }
      signal.addEventListener("abort", abort, { once: true });
      send(`retry: ${RETRY_MS}\n\n`);
      void poll();
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
