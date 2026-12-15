import type { RadioScene } from "../../pipeline/enums/RadioScene.enum";

import type { RadioImportStatus } from "./enums/RadioImportStatus.enum";
export { RadioImportStatus } from "./enums/RadioImportStatus.enum";

/** Các trường Pixabay được phép gửi đến trình duyệt. */
export interface PixabayPreview {
  /** ID gốc của video Pixabay. */
  id: number;
  /** Thời lượng tính bằng giây. */
  seconds: number;
  /** Trang ghi nguồn công khai. */
  pageUrl: string;
  /** Bản xem trước trên CDN Pixabay. */
  previewUrl: string;
  /** Khung hình xem trước trên CDN Pixabay. */
  posterUrl: string;
}

/** Trạng thái quản lý và bằng chứng sử dụng trong các bản dựng hiện tại. */
export interface RadioLibraryClip extends PixabayPreview {
  /** Bối cảnh do chủ kênh chọn. */
  scene: RadioScene;
  /** Cho phép khôi phục mà vẫn giữ lịch sử dùng. */
  disabled: boolean;
  /** Trạng thái file trong quy trình nhập. */
  status: `${RadioImportStatus}`;
  /** Tổng số đoạn đã dùng clip trong các bản dựng hiện hành. */
  usageCount: number;
  /** Mỗi video đã dùng chỉ xuất hiện một lần. */
  videos: { id: number; title: string }[];
}
