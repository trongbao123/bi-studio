import { createServer, type Server } from "node:http";
import { BRIDGE_HOST, BRIDGE_PORT, HTTP_NO_CONTENT, HTTP_OK, WAKE_PATH } from "./constants/web-bridge.constant";

/** Header CORS cho một lần gọi từ trình duyệt. */
export type CorsHeaders = Record<string, string>;

/** Cách cầu nối phản hồi Studio. */
export interface WakeServerHandlers {
  /** Studio vừa mở — bắt đầu lượt viết nếu đang rảnh. */
  onWake: () => void;
  /** Trạng thái hiện tại cho đèn trên Studio. */
  status: () => unknown;
  /** Origin được phép gọi. */
  allowedOrigins: string[];
}

/**
 * Header cho phép Studio (https) gọi cổng cục bộ: CORS + Private Network Access; origin lạ không được cấp.
 * @param origin - header Origin của request
 * @param allowedOrigins - danh sách Studio hợp lệ
 * @returns header cần gắn
 */
export function wakeCorsHeaders(origin: string | undefined, allowedOrigins: string[]): CorsHeaders {
  const allowed = origin !== undefined && allowedOrigins.includes(origin);
  if (!allowed) {
    return {};
  }

  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Private-Network": "true",
    "Vary": "Origin",
  };
}

/**
 * Mở cổng cục bộ nhận lệnh đánh thức và hỏi trạng thái.
 * @param handlers - việc làm khi được gọi
 * @returns server đang nghe
 */
export function startWakeServer(handlers: WakeServerHandlers): Server {
  const server = createServer((request, response) => {
    const headers = wakeCorsHeaders(request.headers.origin, handlers.allowedOrigins);
    const url = request.url ?? "";

    if (request.method === "OPTIONS") {
      response.writeHead(HTTP_NO_CONTENT, headers).end();
      return;
    }

    if (url.startsWith(WAKE_PATH)) {
      handlers.onWake();
    }

    const body = JSON.stringify(handlers.status());
    response.writeHead(HTTP_OK, { ...headers, "Content-Type": "application/json" }).end(body);
  });
  server.listen(BRIDGE_PORT, BRIDGE_HOST);

  return server;
}
