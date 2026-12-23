import { setTimeout as pause } from "node:timers/promises";

/**
 * Chờ trước khi hỏi lại phiên upload; tách riêng để test không phải chờ thật.
 * @param delayMs - số mili giây
 */
export async function waitBeforeRecheck(delayMs: number): Promise<void> {
  await pause(delayMs);
}
