import { eq } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";

const IMAGE_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
/** Link ký sẵn của GitHub hết hạn sau ~5 phút → chỉ cache chuyển hướng ngắn hơn thế. */
const REDIRECT_CACHE = "private, max-age=240";
const IMMUTABLE_CACHE = "private, max-age=31536000, immutable";

/**
 * Id asset GitHub của file. URL ảnh trên Studio đã mang sẵn `?v=<id asset>` → dùng luôn, KHÔNG hỏi DB: trang flow tải ~80 ảnh cùng
 * lúc, mỗi ảnh một kết nối Supabase làm cạn pool → chính trang chờ tới hết 300 giây ("This page couldn't load", 29/11/2026).
 * Repo public nên id asset không phải bí mật. Không có `v` (link tải video/thumbnail cũ) thì tra DB như trước.
 */
async function resolveAssetId(videoId: number, file: string, version: string | null): Promise<number | null> {
  if (version && /^\d+$/.test(version)) return Number(version);
  const [v] = await db().select({ assets: videos.assets }).from(videos).where(eq(videos.id, videoId));
  return v?.assets[file] ?? null;
}

/**
 * Tải file từ GitHub Release (repo public từ 11/2026).
 * - Ảnh (thumbnail, ảnh cảnh): nhỏ nên stream qua đây để trình duyệt cache lâu dài (immutable) — an toàn vì URL mang `?v=<id asset>`, render lại thì URL đổi.
 * - Video / audio: lớn nên lấy link ký sẵn của GitHub rồi chuyển hướng, không stream qua Vercel.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/videos/[id]/[file]">) {
  const { id, file } = await ctx.params;
  const assetId = await resolveAssetId(Number(id), file, new URL(request.url).searchParams.get("v"));
  if (!assetId) return new Response("Không có file", { status: 404 });

  const assetUrl = `https://api.github.com/repos/${process.env.GH_REPO}/releases/assets/${assetId}`;
  const headers = { Authorization: `Bearer ${process.env.GH_TOKEN}`, Accept: "application/octet-stream" };
  const imageType = IMAGE_TYPES[file.split(".").pop()?.toLowerCase() ?? ""];

  if (imageType) {
    const res = await fetch(assetUrl, { headers });
    if (!res.ok || !res.body) return new Response(`GitHub trả ${res.status}`, { status: 502 });
    const versioned = new URL(request.url).searchParams.get("v") === String(assetId);
    return new Response(res.body, { headers: { "Content-Type": imageType, "Cache-Control": versioned ? IMMUTABLE_CACHE : "private, max-age=60" } });
  }

  let res = await fetch(assetUrl, { headers, redirect: "manual" });
  let location = res.headers.get("location");
  // Repo đổi tên (ma-ton-studio → bi-studio): GitHub trả 301 về chính API (cần token), không phải link tải ký sẵn →
  // trình duyệt theo 301 không có token nên video không phát. Theo tiếp 1 lần ở server để lấy link tải thật.
  if (location?.startsWith("https://api.github.com/")) {
    res = await fetch(location, { headers, redirect: "manual" });
    location = res.headers.get("location");
  }
  if (!location) return new Response(`GitHub trả ${res.status}`, { status: 502 });
  return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": REDIRECT_CACHE } });
}
