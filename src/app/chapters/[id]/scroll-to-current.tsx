"use client";

import { useEffect } from "react";

/**
 * Cuộn cột chương tới chương đang mở ngay khi trang dựng xong, để chương hiện tại luôn nằm trong tầm nhìn.
 * @returns Không vẽ gì.
 */
export function ScrollToCurrent() {
  useEffect(() => {
    const current = document.querySelector<HTMLElement>("[aria-current='page']");
    const column = current?.closest<HTMLElement>(".ch-col");
    if (current && column) {
      column.scrollTop = current.offsetTop - column.clientHeight / 2;
    }
  }, []);

  return null;
}
