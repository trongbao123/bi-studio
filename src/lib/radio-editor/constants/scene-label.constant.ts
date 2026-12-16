import { SceneFraming, SceneMotion } from "../enums/SceneCamera.enum";
import type { Emotion } from "@/lib/crew/channel-style";
import type { EdlShot } from "@/lib/crew/edl";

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

/** Nhãn chuyển động máy quay của EDL khi cảnh dựng lại từ ảnh tĩnh. */
export const EDL_CAMERA_MOVE_LABEL: Record<EdlShot["camera"]["move"], string> = {
  hold: "đứng yên",
  push_in: "lại gần",
  pull_out: "lùi ra",
  pan_left: "lia trái",
  pan_right: "lia phải",
  tilt_up: "nhấc lên",
};

/** Nhãn khi EDL không có chuyển động riêng của cảnh hoặc cảnh gốc là clip động. */
export const DEFAULT_STILL_MOTION_LABEL = "chuyển động mặc định";

/** Tiền tố nhãn làn Máy quay cho cảnh chưa chọn máy quay trong nháp. */
export const STILL_SCENE_LABEL_PREFIX = "Ảnh tĩnh + ";

/** Cảnh báo khi lưu phụ đề của cảnh gốc là clip i2v. */
export const MOTION_CLIP_CAPTION_WARNING = "Cảnh này sẽ dựng lại từ ảnh, mất chuyển động clip";
