// Dòng thời gian dựng video dài — THUẦN, dùng chung cho đường ffmpeg CPU (buildVideo) và kernel Kaggle (kaggle/render/run.py).
// Kernel chỉ nhận kết quả của file này (manifest) nên hai đường cắt cảnh giống hệt nhau.

export const FPS = 30;
/** Mỗi nhóm crossfade tối đa bấy nhiêu cảnh (nhóm lớn quá ffmpeg tốn RAM); giữa các nhóm là cắt thẳng. */
export const GROUP_SIZE = 12;
/** Thời lượng crossfade giữa hai ảnh khác nhau (giây). */
export const FADE = 0.8;
/** Cắt giữa các khung của CÙNG 1 ảnh: chuyển rất nhanh (gần như cắt thẳng); đổi ảnh vẫn crossfade FADE. */
export const QUICK_CUT = 0.2;
export const SHOT_SECONDS = 10;
/** Cảnh hành động chỉ cắt nhanh hơn (không rung, không chớp — người xem thấy khó chịu). */
export const ACTION_SHOT_SECONDS = 5;
/** Zoom tối đa của chuyển động máy quay — thấp để không phóng ảnh nguồn (chỉ ~1MP) quá tay gây mờ. */
export const ZOOM = 0.06;
export const MOTIONS = ["in", "left", "out", "right", "up", "in"] as const;
export type Motion = (typeof MOTIONS)[number];

/** Khung máy ảo trên cùng 1 ảnh (phần trăm cạnh ảnh): toàn → trung → cận (mặt thường ở nửa trên, giữa) → trung lệch. */
export type ShotFrame = { x: number; y: number; w: number };

export type PlannedShot = { image: number; k: number; seconds: number; action: boolean; motion: Motion; frame: ShotFrame | undefined; fade: number; fx: "fade" };

export type ShotPlanInput = {
  scenes: { start: number; end: number }[];
  /** Cảnh i là cảnh hành động (cắt nhanh hơn). */
  actions: boolean[];
  shotSeconds?: number;
  frames?: ShotFrame[];
};

/** Mỗi ảnh (1 scene) tách thành nhiều cảnh ~`shotSeconds` với kiểu máy quay khác nhau. */
export function planLongShots(o: ShotPlanInput): PlannedShot[] {
  return o.scenes.flatMap((sc, i) => {
    const action = o.actions[i] ?? false;
    const n = Math.max(1, Math.round((sc.end - sc.start) / (action ? ACTION_SHOT_SECONDS : o.shotSeconds ?? SHOT_SECONDS)));
    const len = (sc.end - sc.start) / n;
    return Array.from({ length: n }, (_, k): PlannedShot => ({
      image: i, k, seconds: len, action,
      motion: MOTIONS[(i * 2 + k) % MOTIONS.length],
      // Shot đầu của ảnh = toàn cảnh; các shot sau đổi khung, chuyển nhanh như máy quay đổi góc.
      frame: o.frames ? o.frames[k === 0 ? 0 : 1 + ((k - 1 + i) % (o.frames.length - 1))] : undefined,
      fade: o.frames && k > 0 ? QUICK_CUT : FADE,
      fx: "fade",
    }));
  });
}

/** Cảnh j có crossfade sang cảnh j+1 không: không ở cuối nhóm và không phải cảnh cuối. */
export const fadesToNext = (j: number, count: number) => j % GROUP_SIZE !== GROUP_SIZE - 1 && j !== count - 1;

export type TimelineShot = {
  index: number;
  image: number;
  motion: Motion;
  frame: ShotFrame | null;
  /** Khung toàn cục đầu tiên của cảnh (cộng dồn từ thời lượng danh nghĩa, làm tròn một lần ở mỗi mốc → không trôi). */
  startFrame: number;
  /** Số khung máy quay của cảnh = phần danh nghĩa + đuôi chồng sang cảnh sau (chuyển động chia theo số này, như zoompan). */
  frames: number;
  /** Số khung đầu hoà với đuôi cảnh trước (xfade tuyến tính); 0 ở đầu nhóm → cắt thẳng. */
  fadeInFrames: number;
};

export type Timeline = { shots: TimelineShot[]; totalFrames: number };

/** Khung cộng dồn: mốc bắt đầu cảnh = round(tổng giây danh nghĩa trước nó × fps); cảnh cuối kết thúc đúng round(tổng giây × fps). */
export function buildTimeline(shots: PlannedShot[], fps = FPS): Timeline {
  const starts: number[] = [];
  let seconds = 0;
  for (const sh of shots) {
    starts.push(Math.round(seconds * fps));
    seconds += sh.seconds;
  }
  const totalFrames = Math.round(seconds * fps);
  const nominal = (j: number) => Math.max(1, (starts[j + 1] ?? totalFrames) - starts[j]);
  const fadeIn = (j: number) => (j > 0 && fadesToNext(j - 1, shots.length) ? Math.min(Math.round(shots[j].fade * fps), nominal(j - 1), nominal(j)) : 0);
  return {
    totalFrames,
    shots: shots.map((sh, j) => ({
      index: j, image: sh.image, motion: sh.motion, frame: sh.frame ?? null,
      startFrame: starts[j],
      frames: nominal(j) + (j + 1 < shots.length ? fadeIn(j + 1) : 0),
      fadeInFrames: fadeIn(j),
    })),
  };
}
