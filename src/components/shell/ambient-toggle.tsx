"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { AMBIENT_TOGGLE_EVENT, readAmbientOff } from "./ambient-bg";
import { AMBIENT_OFF_KEY } from "./ambient-quality";
import { SIDE_ICON_SIZE } from "./constants/shell.constant";

/** Giá trị lưu khi tắt nền. */
const OFF_VALUE = "1";

/** Giá trị lưu khi bật nền. */
const ON_VALUE = "0";

/**
 * Công tắc bật/tắt nền chùm sáng cho máy yếu; lưu ở trình duyệt.
 * @returns nút công tắc
 */
export function AmbientToggle() {
  const [isOff, setOff] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setOff(readAmbientOff()));

    return () => cancelAnimationFrame(frame);
  }, []);

  const toggle = () => {
    const next = !isOff;
    const stored = next ? OFF_VALUE : ON_VALUE;

    setOff(next);
    try {
      window.localStorage.setItem(AMBIENT_OFF_KEY, stored);
    } catch (error) {
      console.warn("ambient: không lưu được cài đặt", error);
    }

    window.dispatchEvent(new Event(AMBIENT_TOGGLE_EVENT));
  };

  const toggleTitle = isOff ? "Bật nền chùm sáng" : "Tắt nền chùm sáng";

  return (
    <button type="button" className="ui-ambient-toggle" aria-pressed={!isOff} aria-label="Nền chùm sáng" title={toggleTitle} onClick={toggle}>
      <Sparkles size={SIDE_ICON_SIZE} aria-hidden="true" />
    </button>
  );
}
