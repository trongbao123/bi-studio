import { RadioScene } from "../../../../pipeline/enums/RadioScene.enum";

/** Tên bối cảnh hiển thị trong bộ lọc và biểu mẫu phân loại. */
export const SCENE_LABELS: Record<RadioScene, string> = {
  [RadioScene.Village]: "Làng quê",
  [RadioScene.Rice]: "Đồng lúa",
  [RadioScene.Market]: "Chợ",
  [RadioScene.Night]: "Phố đêm",
  [RadioScene.Rain]: "Mưa",
  [RadioScene.Hospital]: "Bệnh viện",
  [RadioScene.River]: "Sông nước",
  [RadioScene.House]: "Nhà cũ / sân",
  [RadioScene.Kitchen]: "Bếp",
  [RadioScene.Temple]: "Nghĩa trang / chùa",
};

/** Bỏ qua mã bối cảnh ngoài danh mục khi mở liên kết hoặc gửi biểu mẫu. */
export function readScene(value: unknown): RadioScene | undefined {
  return Object.values(RadioScene).find((scene) => scene === value);
}
