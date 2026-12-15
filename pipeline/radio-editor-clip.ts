import { RadioEditConflict } from "@/lib/radio-editor/storage-error";
import path from "node:path";
import { z } from "zod";
import { PIXABAY_SEARCH, STOCK_LIMITS } from "./constants/radio-assets.constant";
import { downloadClip, selectRadioClip } from "./radio-assets";
import { radioFileExists } from "./radio-library";

/** Chỉ ID số do Studio xác thực được đưa vào tên file. */
interface RadioClipRequest {
  /** ID Pixabay. */
  id: number;
  /** Bộ nhớ đệm dành riêng cho job. */
  directory: string;
}

/** Khôi phục đúng clip đã chọn từ cache runner hoặc bản Full HD của chính ID đó. */
export async function materializeRadioEditorClip(request: RadioClipRequest): Promise<string> {
  const name = `${request.id}.mp4`;
  for (const root of [process.env.RADIO_LIBRARY_DIR, process.env.RADIO_STOCK_CACHE_DIR, request.directory]) {
    if (root) {
      const candidate = path.join(root, name);
      if (await radioFileExists(candidate)) {
        return candidate;
      }

    }
  }
  const key = process.env.PIXABAY_API_KEY;
  if (!key) {
    throw new RadioEditConflict("Clip chưa có trên runner và chưa cấu hình Pixabay.");
  }

  const url = new URL(PIXABAY_SEARCH);
  url.search = new URLSearchParams({ id: String(request.id), key }).toString();
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(STOCK_LIMITS.searchMs) });
  if (!response.ok) {
    throw new RadioEditConflict("Pixabay chưa trả clip đã chọn.");
  }

  const payload = z.object({ hits: z.array(z.unknown()) }).parse(await response.json());
  const variant = selectRadioClip(payload.hits);
  if (variant?.id !== request.id) {
    throw new RadioEditConflict("Clip đã chọn không còn bản Full HD.");
  }

  const file = path.join(request.directory, name);
  await downloadClip({ file, link: variant.link });

  return file;
}
