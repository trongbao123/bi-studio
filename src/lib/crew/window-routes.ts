import type { Route } from "@/lib/ai/routing";

/** Model Sonnet thay Opus cho cửa sổ thường: bản gói (claude-cli) và bản API trả phí. */
const SONNET_CLI = "sonnet";
const SONNET_API = "claude-sonnet-5-5";
const OPUS_PATTERN = /opus/i;

/**
 * Chuỗi AI cho một cửa sổ của Film Editor: cửa sổ ĐẦU (mở đầu quyết định giữ chân) giữ nguyên chuỗi đã cấu hình;
 * cửa sổ thường hạ riêng các route Claude đang là Opus xuống Sonnet, giữ nguyên thứ tự + các route dự phòng khác.
 * Chỉ đụng model chứa "opus" nên ghi đè trong DB (crew_overrides) chọn model khác (haiku/sonnet/codex…) vẫn được tôn trọng;
 * ghi đè đặt Opus cho vai thì vẫn bị hạ ở cửa sổ thường (ý đồ của việc tiết kiệm lượt Opus).
 */
export function routesForWindow(routes: Route[], isOpening: boolean): Route[] {
  if (isOpening) return routes;
  return routes.map((route) => {
    if (!OPUS_PATTERN.test(route.model ?? "")) return route;
    if (route.provider === "claude-cli") return { ...route, model: SONNET_CLI };
    if (route.provider === "anthropic") return { ...route, model: SONNET_API };
    return route;
  });
}
