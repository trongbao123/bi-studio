"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AMBIENT_OFF_KEY, isAmbientEnabled } from "./ambient-quality";

/** Tên sự kiện báo công tắc nền đổi. */
export const AMBIENT_TOGGLE_EVENT = "ambient:toggle";

/**
 * Đọc cờ tắt nền; đọc lỗi (chế độ riêng tư) thì coi như bật.
 * @returns true khi chủ kênh đã tắt nền
 */
export function readAmbientOff(): boolean {
  try {
    return window.localStorage.getItem(AMBIENT_OFF_KEY) === "1";
  } catch (error) {
    console.warn("ambient: không đọc được cài đặt", error);

    return false;
  }
}

/**
 * Nền chùm sáng máy chiếu (three.js) đặt phía sau mọi trang làm việc: nạp three động chỉ ở trình duyệt, không chạy ở /login và trang công khai, tắt được bằng công tắc.
 * @returns canvas nền, hoặc null khi không dựng
 */
export function AmbientBg() {
  const pathname = usePathname();
  const [isOff, setOff] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isEnabled = isAmbientEnabled({ pathname, isOff });

  useEffect(() => {
    const sync = () => setOff(readAmbientOff());
    const frame = requestAnimationFrame(sync);

    window.addEventListener(AMBIENT_TOGGLE_EVENT, sync);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener(AMBIENT_TOGGLE_EVENT, sync);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!isEnabled || !canvas) {
      return undefined;
    }

    let disposeScene: (() => void) | null = null;
    let isCancelled = false;
    // clean-scan-allow: import động cần literal để bundler tách chunk
    const threeModule = import("three");
    const sceneModule = import("./ambient-scene");
    const loadModules = Promise.all([threeModule, sceneModule]);
    void loadModules.then(([three, scene]) => {
      if (isCancelled) {
        return;
      }

      disposeScene = scene.createAmbientScene(three, canvas)?.dispose ?? null;
    }).catch((error: unknown) => {
      console.warn("ambient: không nạp được nền", error);
    });

    return () => {
      isCancelled = true;
      disposeScene?.();
    };
  }, [isEnabled]);

  if (!isEnabled) {
    return null;
  }

  return <canvas ref={canvasRef} aria-hidden="true" className="ui-ambient" />;
}
