import { SceneFraming, SceneMotion } from "../enums/SceneCamera.enum";
import type { Emotion } from "@/lib/crew/channel-style";

/** Nhãn cảm xúc do EDL của cảnh xác định. */
export const SCENE_EMOTION_LABEL: Record<Emotion, string> = {
  tension: "Căng thẳng",
  sadness: "Buồn",
  triumph: "Hân hoan",
  calm: "Bình lặng",
  awe: "Kinh ngạc",
  dread: "Lo sợ",
};

/** Lý do khoá lời đọc cho bản Chuyện đời đã trộn nhạc. */
export const LIFE_SPEECH_RESTRICTION = "Video này không có stem nhạc riêng — sửa lời đọc sẽ làm mất nhạc; chỉ sửa được phụ đề/ảnh/máy quay";

/** Nhãn hiển thị cho SceneFraming. */
export const SCENE_FRAMING_LABEL = {
  [SceneFraming.Full]: "Toàn thân",
  [SceneFraming.Medium]: "Nửa người",
  [SceneFraming.Close]: "Cận mặt",
} as const;

/** Nhãn hiển thị cho SceneMotion. */
export const SCENE_MOTION_LABEL = {
  [SceneMotion.Still]: "Đứng yên",
  [SceneMotion.Push]: "Lại gần",
  [SceneMotion.Pull]: "Lùi ra",
  [SceneMotion.Rise]: "Nhấc lên",
  [SceneMotion.Lower]: "Hạ thấp",
} as const;
