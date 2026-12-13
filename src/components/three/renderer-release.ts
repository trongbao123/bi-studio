import type { WebGLRenderer } from "three";

/**
 * Giải phóng renderer rồi nhả hẳn context WebGL để tab không giữ GPU context của nền đã bỏ.
 *
 * @remarks Context đã mất sẵn thì `forceContextLoss` có thể ném; bỏ qua vì không còn gì để nhả.
 */
export function releaseRenderer(renderer: Pick<WebGLRenderer, "dispose" | "forceContextLoss">): void {
  renderer.dispose();
  try {
    renderer.forceContextLoss();
  } catch {
    return;
  }
}
