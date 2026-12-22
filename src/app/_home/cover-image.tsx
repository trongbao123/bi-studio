"use client";

import { useState } from "react";

/** Dữ liệu ảnh bìa có ô chữ dự phòng. */
export interface CoverImageProps {
  /** Địa chỉ ảnh bìa; null khi chưa có. */
  src: string | null;
  /** Chữ hiện trong ô dự phòng. */
  text: string;
  /** Khoá màu nền ô dự phòng. */
  tile: string;
  /** Class thêm cho ô. */
  className?: string;
}

/**
 * Ảnh bìa video; chưa có hoặc tải lỗi thì hiện ô chữ nền màu.
 * @param props - địa chỉ ảnh, chữ và màu dự phòng
 * @returns ảnh hoặc ô chữ
 */
export function CoverImage({ src, text, tile, className }: CoverImageProps) {
  const [isBroken, setBroken] = useState(false);
  const classes = `ui-thumb ${className ?? ""}`.trim();
  if (!src || isBroken) {
    return <span className={classes} data-tile={tile} aria-hidden="true"><span className="ui-thumb-text">{text}</span></span>;
  }

  // eslint-disable-next-line @next/next/no-img-element -- ảnh bìa lấy qua /api/videos, đã có Cache-Control immutable
  return <img className={classes} src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />;
}
