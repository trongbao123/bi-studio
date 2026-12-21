"use client";

import { useEffect } from "react";

/**
 * Cuộn cột chương tới chương đang mở ngay khi trang dựng xong, để chương hiện tại luôn nằm trong tầm nhìn.
 * @returns Không vẽ gì.
 */
export function ScrollToCurrent() {
  useEffect(() => {
    const current = document.querySelector<HTMLElement>(".ch-left [aria-current='page']");
    const column = current?.closest<HTMLElement>(".ch-col");
    if (current && column) {
      const offset = current.getBoundingClientRect().top - column.getBoundingClientRect().top;

      column.scrollTop += offset - column.clientHeight / 2;
    }
  }, []);

  return null;
}
