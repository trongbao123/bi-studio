import { AsyncLocalStorage } from "node:async_hooks";
import type { ImageRoute } from "@/lib/ai/routing";
import { WEB_IMAGE_PROVIDER } from "@/lib/web-artist/constants/web-artist.constant";
import { isWebArtistPrimary } from "@/lib/web-artist/routing";

/** Cờ "đang trong lượt renderVideo": chỉ lượt đó biết gom ảnh thiếu vào hàng vẽ. */
const gatherStorage = new AsyncLocalStorage<boolean>();

/**
 * Chạy việc trong ngữ cảnh gom ảnh chờ extension vẽ; `drawImage` chỉ ném sentinel chờ vẽ ở trong ngữ cảnh này.
 * @param work - việc cần chạy (thường là cả lượt renderVideo)
 * @returns kết quả của việc
 */
export function gatherWebImages<T>(work: () => Promise<T>): Promise<T> {
  const gathered = gatherStorage.run(true, work);

  return gathered;
}

/**
 * Đang trong ngữ cảnh gom ảnh chờ extension vẽ hay không.
 * @returns true khi đang trong renderVideo
 */
export function isWebArtistGathering(): boolean {
  const isGathering = Boolean(gatherStorage.getStore());

  return isGathering;
}

/**
 * AI vẽ cho nơi gọi cần ảnh ngay (đổi ảnh theo ghi chú, vẽ lại chân dung radio, thumbnail làm lại, nhánh lịch sử): bỏ "Vẽ trên trình duyệt"
 * vì chỉ nhánh chuyện đời của renderVideo biết gom ảnh thiếu vào hàng vẽ. Chỉ còn web thì rỗng, không lùi về nguồn ngoài cấu hình.
 * @param list - danh sách theo cài đặt
 * @returns danh sách vẽ được ngay (có thể rỗng)
 */
export function routesForImmediateDraw(list: ImageRoute[]): ImageRoute[] {
  const immediate = list.filter((route) => route.provider !== WEB_IMAGE_PROVIDER);

  return immediate;
}

/**
 * AI vẽ cho lần vẽ này: giữ route web chỉ khi đang gom ảnh VÀ web đứng đầu cài đặt trong DB (cùng predicate với UI, /next và hàng đợi);
 * còn lại bỏ web để route khác hết lượt hay lỗi thì lỗi thường, không ném sentinel chờ vẽ mà không ai phục vụ.
 * @param list - danh sách theo cài đặt
 * @returns danh sách dùng để vẽ (có thể rỗng)
 */
export async function routesForCurrentDraw(list: ImageRoute[]): Promise<ImageRoute[]> {
  const keepsWebRoute = isWebArtistGathering() && (await isWebArtistPrimary());

  return keepsWebRoute ? list : routesForImmediateDraw(list);
}
