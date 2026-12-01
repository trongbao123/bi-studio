/** Cảnh 3D theo route: hero (đầy đủ), hero-lite (nhẹ), ambient (nền trôi), off (tắt hẳn, dừng loop + dispose). */
export type RouteScene = "hero" | "hero-lite" | "ambient" | "off";

const HERO_PATHS: ReadonlySet<string> = new Set(["/login", "/about", "/privacy"]);
const VIDEO_DETAIL = /^\/videos\/[^/]+\/?$/;

/** Bỏ dấu "/" cuối (trừ gốc) để "/about/" và "/about" cùng một cảnh. */
function normalizePath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

/** Chọn cảnh cho pathname. `/videos` (danh sách) vẫn là ambient; chỉ `/videos/[id]` mới tắt. */
export function routeScene(pathname: string): RouteScene {
  const path = normalizePath(pathname);
  if (HERO_PATHS.has(path)) return "hero";
  if (path === "/") return "hero-lite";
  if (VIDEO_DETAIL.test(path)) return "off";
  return "ambient";
}
