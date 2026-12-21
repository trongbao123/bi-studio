import type { QcMarker } from "../video-detail";

/** Nguồn trình phát khi đã có bản dựng. */
export interface PlayerSource {
  /** Địa chỉ `long.mp4` kèm bản dựng. */
  src: string;
  /** Ảnh bìa, undefined khi chưa có. */
  poster: string | undefined;
  /** Vạch đỏ ở các cảnh máy QC chê. */
  markers: QcMarker[];
}
