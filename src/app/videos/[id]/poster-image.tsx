"use client";

import { useState } from "react";

/** Khung chữ thay cho ảnh bìa chưa có hoặc không tải được. */
const NO_POSTER_CLASS = "grid aspect-video place-items-center rounded-lg border border-dashed border-border-strong text-sm text-muted";

/**
 * Ảnh bìa; chưa có hoặc tải lỗi thì hiện ô chữ thay vì icon ảnh vỡ.
 * @param props - địa chỉ ảnh, undefined khi chưa có
 * @returns ảnh hoặc ô chữ
 */
export function PosterImage({ src }: { src: string | undefined }) {
  const [hasFailed, setHasFailed] = useState(false);
  if (!src || hasFailed) {
    return <div className={NO_POSTER_CLASS}>Chưa có ảnh bìa</div>;
  }

  // eslint-disable-next-line @next/next/no-img-element -- ảnh bìa từ kho tệp hoặc YouTube
  return <img src={src} alt="Ảnh bìa" onError={() => setHasFailed(true)} className="aspect-video w-full rounded-lg object-cover" />;
}
