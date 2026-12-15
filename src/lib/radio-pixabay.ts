import { z } from "zod";
import { PIXABAY_SEARCH, STOCK_LIMITS } from "../../pipeline/constants/radio-assets.constant";
import type { PixabayPreview } from "./radio-library-types";

/** Kích thước và URL của một bản video do Pixabay cung cấp. */
const videoVersion = z.object({ width: z.number(), height: z.number(), url: z.string(), thumbnail: z.string().optional() });
/** Các trường cần đọc để chọn clip từ kết quả Pixabay. */
const pixabayHit = z.object({ id: z.number().int().positive(), duration: z.number(), pageURL: z.string(), videos: z.record(z.string(), videoVersion) });

/** Chỉ các URL CDN tĩnh không mang thông tin truy vấn mới được hiển thị. */
function isPixabayMedia(mediaUrl: string | undefined): mediaUrl is string {
  if (!mediaUrl || !URL.canParse(mediaUrl)) {
    return false;
  }

  const url = new URL(mediaUrl);

  return url.origin === "https://cdn.pixabay.com" && !url.username && !url.password && !url.search && !url.hash;
}

/** Chọn bản xem nhỏ cho trình duyệt khi bản gốc đáp ứng tiêu chuẩn nhập. */
export function pixabayPreview(rawHit: unknown): PixabayPreview | undefined {
  const parsed = pixabayHit.safeParse(rawHit);
  if (!parsed.success) {
    return;
  }

  const { id, videos, duration, pageURL } = parsed.data;
  const page = URL.parse(pageURL);
  const matchesSource = page?.origin === "https://pixabay.com" && page.pathname.endsWith(`-${id}/`);
  if (!matchesSource) {
    return;
  }

  const versions = Object.values(videos);
  const hasLandscapeSource = versions.some(v => v.width >= STOCK_LIMITS.width && v.height >= STOCK_LIMITS.height && v.width > v.height);
  if (!hasLandscapeSource || duration < STOCK_LIMITS.preferredSeconds) {
    return;
  }

  const preview = versions.filter(v => isPixabayMedia(v.url) && isPixabayMedia(v.thumbnail)).sort((a, b) => a.width - b.width)[0];
  if (!preview?.thumbnail) {
    return;
  }

  return { id, seconds: duration, posterUrl: preview.thumbnail, previewUrl: preview.url, pageUrl: `https://pixabay.com/videos/id-${id}/` };
}

/** Tra cứu trên server bằng từ khoá hoặc bằng chính ID được yêu cầu nhập. */
export async function queryRadioPixabay(filter: { q: string } | { id: string }): Promise<PixabayPreview[]> {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) {
    throw new Error("Chưa cấu hình khóa Pixabay.");
  }

  const url = new URL(PIXABAY_SEARCH);
  url.search = new URLSearchParams({ ...filter, key, safesearch: "true", video_type: "film", min_width: "1920", min_height: "1080" }).toString();
  try {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(STOCK_LIMITS.searchMs), next: { revalidate: 86400 } });
    if (!response.ok) {
      throw new Error("Pixabay");
    }

    const result = await response.json();
    const hits = z.array(z.unknown()).parse(result.hits);
    const previews = hits.map(pixabayPreview).filter((clip): clip is PixabayPreview => Boolean(clip));

    return previews;
  } catch {
    throw new Error("Chưa thể lấy kết quả từ Pixabay.");
  }
}
