import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { IMAGE_ROUTING_KEY, normalizeImageRouting } from "@/lib/ai/routing";
import { WEB_IMAGE_PROVIDER } from "./constants/web-artist.constant";

/**
 * Web đứng đầu cài đặt AI vẽ ảnh (trang Cài đặt AI), đọc thẳng `app_settings`: không cần secret, không nạp pipeline vẽ,
 * nên dùng được ở route Vercel và UI. Không lọc theo key đang có như `imageRouting` của runner.
 * @returns true khi route đầu tiên là "Vẽ trên trình duyệt"
 */
export async function isWebArtistPrimary(): Promise<boolean> {
  const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, IMAGE_ROUTING_KEY));
  const routes = normalizeImageRouting(row?.value ?? null);

  return routes[0]?.provider === WEB_IMAGE_PROVIDER;
}
