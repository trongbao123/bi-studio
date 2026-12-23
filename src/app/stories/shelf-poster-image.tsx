"use client";

import { BookOpen } from "lucide-react";
import { useState } from "react";

/** Chiều rộng bìa (px). */
const COVER_WIDTH = 128;

/** Chiều cao bìa (px), tỉ lệ 2:3. */
const COVER_HEIGHT = 192;

/** Cỡ biểu tượng bìa trống. */
const COVER_ICON_SIZE = 28;

/** Thuộc tính ảnh bìa bộ truyện. */
interface ShelfPosterImageProps {
  /** Địa chỉ ảnh; null khi chưa có. */
  src: string | null;
  /** Chữ của bìa dự phòng. */
  text: string;
}

/**
 * Ảnh bìa bộ truyện; chưa có hoặc tải lỗi thì rơi về bìa chữ.
 * @param props - địa chỉ ảnh và chữ dự phòng
 * @returns ảnh hoặc bìa chữ
 */
export function ShelfPosterImage({ src, text }: ShelfPosterImageProps) {
  const [isBroken, setIsBroken] = useState(false);
  if (!src || isBroken) {
    return <span className="st-poster-text"><BookOpen size={COVER_ICON_SIZE} aria-hidden="true" /> {text}</span>;
  }

  /**
   * Ảnh lỗi trước khi trang hydrate thì `onError` không chạy nữa nên xét lại lúc gắn vào DOM.
   * @param image - Ảnh vừa gắn, null khi tháo
   * @returns Không trả gì
   */
  const markBrokenImage = (image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth === 0) {
      setIsBroken(true);
    }
  };

  // eslint-disable-next-line @next/next/no-img-element -- thumbnail GitHub Release qua redirect
  return <img ref={markBrokenImage} src={src} alt="" width={COVER_WIDTH} height={COVER_HEIGHT} loading="lazy" decoding="async" onError={() => setIsBroken(true)} />;
}
