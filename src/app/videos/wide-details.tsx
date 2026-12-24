"use client";

import { type ReactNode, useEffect, useRef } from "react";

/** Màn đủ rộng để mở sẵn khối gập. */
const WIDE_QUERY = "(min-width: 1700px)";

/**
 * Khối gập mở sẵn trên màn rộng.
 * @param props - tên khối và nội dung
 * @returns khối gập
 */
export function WideDetails({ summary, children }: { summary: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && window.matchMedia(WIDE_QUERY).matches) {
      ref.current.open = true;
    }
  }, []);

  return (
    <details ref={ref} className="vh-details">
      <summary>{summary}</summary>
      <div>{children}</div>
    </details>
  );
}
