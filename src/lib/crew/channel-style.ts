// Phong cách dựng theo kênh — biên kẹp mà `edl.ts` dùng để xác thực EDL AI trả về. Mọi hằng số ở đây là
// biên hiện tại của 2 kênh (lịch sử: Sử Ký Kể Chuyện; chuyện đời: Chuyện Đời Lắng Đọng), không phải đo đạc A/B.

/** Kiểu chuyển cảnh Editor được dùng; mỗi kênh chỉ cho một tập con (lịch sử không cho `crossfade`/`flash`). */
export const TRANSITION_TYPES = ["cut", "crossfade", "ink", "smoke", "flash", "dip_black"] as const;
export type TransitionType = (typeof TRANSITION_TYPES)[number];

/** Tông màu Colorist có thể gán cho một cảnh. */
export const GRADES = ["sepia_warm", "sepia_cold", "night", "fire", "neutral"] as const;
export type Grade = (typeof GRADES)[number];

/** Loại hiệu ứng âm thanh tổng hợp (không vướng bản quyền) mà Sound Designer có thể đặt vào EDL. */
export const SFX_TYPES = [
  "drum",
  "shout",
  "horn",
  "fire",
  "water",
  "wind",
  "thunder",
  "impact",
  "whoosh",
  "rain",
] as const;
export type SfxType = (typeof SFX_TYPES)[number];

/** Nhịp cảnh Editor được tách/gộp shot trong biên [min,max] giây của từng mức. */
export const PACES = ["slow", "normal", "fast"] as const;
export type Pace = (typeof PACES)[number];

/** Đường máy quay EDL; khớp `cameraMove` của renderer (không phải mọi kênh/renderer hỗ trợ hết). */
export const CAMERA_MOVES = ["hold", "push_in", "pull_out", "pan_left", "pan_right", "tilt_up"] as const;
export type CameraMove = (typeof CAMERA_MOVES)[number];

/** Cảm xúc chủ đạo của một shot — Film Editor gán, Colorist/QC đọc lại để chấm nhất quán. */
export const EMOTIONS = ["tension", "sadness", "triumph", "calm", "awe", "dread"] as const;
export type Emotion = (typeof EMOTIONS)[number];

/** Danh sách đóng các nhấn nhá dựng — `hero_clip` là cảnh Video Artist (P2, §7.2) có thể làm clip động. */
export const EMPHASIS_TAGS = ["title_card_slam", "freeze_frame", "hero_clip"] as const;
export type Emphasis = (typeof EMPHASIS_TAGS)[number];

/** Hai kênh đang vận hành; `defaultEdl`/`clampEdl` nhận giá trị này để chọn đúng biên kênh. */
export type ChannelId = "lich-su" | "chuyen-doi";

/** Biên phong cách một kênh — `clampEdl` kẹp mọi giá trị EDL AI trả về vào các biên này. */
export type ChannelStyle = {
  transitions: TransitionType[];
  maxZoom: number;
  /** Chuyển cảnh thuộc danh sách này mới bị tính vào `maxNonCutPerMinute` (vd chuyện đời: crossfade không tính). */
  cappedTransitions: TransitionType[];
  maxNonCutPerMinute: number;
  /** Trần giây chuyển cảnh — biên tuyệt đối; còn bị kẹp thêm theo tỉ lệ độ dài shot (`edl.ts`). */
  maxTransitionSeconds: number;
  paceSeconds: Record<Pace, [number, number]>;
  grades: Grade[];
  sfx: SfxType[];
  /** Đường máy quay renderer kênh này đã làm được hôm nay — máy lạ/chưa làm được thì giữ máy mặc định. */
  cameraMoves: CameraMove[];
  coldOpenSeconds: [number, number];
};

const LICH_SU_PACE_SECONDS: Record<Pace, [number, number]> = {
  slow: [6, 10],
  normal: [3, 6],
  fast: [1.5, 3],
};

const CHUYEN_DOI_PACE_SECONDS: Record<Pace, [number, number]> = {
  slow: [8, 14],
  normal: [8, 12],
  fast: [3, 5],
};

/** Biên dựng theo kênh — lịch sử: chỉ cắt cứng/mực/khói/đen; chuyện đời: tĩnh, cảm xúc, thêm crossfade. */
export const CHANNEL_STYLE: Record<ChannelId, ChannelStyle> = {
  "lich-su": {
    transitions: ["cut", "ink", "smoke", "dip_black"],
    maxZoom: 1.12,
    cappedTransitions: ["ink", "smoke", "dip_black"],
    maxNonCutPerMinute: 3,
    maxTransitionSeconds: 1.2,
    paceSeconds: LICH_SU_PACE_SECONDS,
    grades: [...GRADES],
    sfx: [...SFX_TYPES],
    cameraMoves: ["hold", "push_in", "pan_right"],
    coldOpenSeconds: [30, 45],
  },
  "chuyen-doi": {
    transitions: ["cut", "crossfade", "dip_black"],
    maxZoom: 1.1,
    // crossfade là mặc định hôm nay (hằng `FADE`) — không tính vào trần/phút, chỉ dip_black (hiệu ứng mới) mới tính.
    cappedTransitions: ["dip_black"],
    maxNonCutPerMinute: 3,
    maxTransitionSeconds: 1.0,
    paceSeconds: CHUYEN_DOI_PACE_SECONDS,
    grades: [...GRADES],
    sfx: [...SFX_TYPES],
    cameraMoves: [...CAMERA_MOVES],
    coldOpenSeconds: [0, 0],
  },
};
