/** Thời gian mỗi pha trong trang (ms) của một khung. */
export type FrameTiming = { render: number; encode: number };

declare global {
  interface Window {
    renderFrame(index: number): Promise<FrameTiming>;
    __pushFrame(base64Jpeg: string): Promise<void>;
  }
}
