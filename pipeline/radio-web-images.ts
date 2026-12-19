import { randomUUID } from "node:crypto";
import { rename, rm } from "node:fs/promises";
import { WebArtistPendingError, type WebImageRequest } from "@/lib/web-artist/web-artist";
import { RADIO_PICTURE } from "./constants/radio-assets.constant";
import { ffmpeg } from "./ffmpeg";
import { drawImage } from "./images";

/** File và prompt để dựng ảnh người kể radio. */
export interface RadioPortraitFiles {
  /** Prompt vẽ ảnh người kể. */
  prompt: string;
  /** Ảnh gốc do AI vẽ. */
  original: string;
  /** Ảnh png đã tách nền. */
  portrait: string;
}

/**
 * Còn ảnh chờ extension vẽ thì dừng êm cả lượt, để một lượt đăng ký đủ ảnh người kể lẫn phong cảnh.
 * @param pendingImages - ảnh còn chờ vẽ
 * @throws WebArtistPendingError khi còn ảnh chờ
 */
export function throwIfWebArtPending(pendingImages: WebImageRequest[]): void {
  if (pendingImages.length > 0) {
    throw new WebArtistPendingError(pendingImages);
  }
}

/**
 * Vẽ ảnh người kể rồi tách nền thành png. Ảnh chờ extension vẽ thì trả yêu cầu để gom cùng ảnh phong cảnh.
 * @param portraitFiles - prompt, ảnh gốc và ảnh png đích
 * @returns ảnh còn chờ vẽ (rỗng khi đã dựng xong png)
 */
export async function drawRadioPortrait(portraitFiles: RadioPortraitFiles): Promise<WebImageRequest[]> {
  const { prompt, original, portrait } = portraitFiles;
  try {
    await drawImage(prompt, original, RADIO_PICTURE.portrait);
  } catch (error) {
    if (error instanceof WebArtistPendingError) {
      return error.requests;
    }

    throw error;
  }

  const partial = `${portrait}.${randomUUID()}.png`;
  try {
    await ffmpeg(["-i", original, "-vf", RADIO_PICTURE.matte, "-frames:v", "1", partial]);
    await rename(partial, portrait);
  } finally {
    await rm(partial, { force: true });
  }

  return [];
}
