// Dòng thời gian dựng video dài — THUẦN, dùng chung cho đường ffmpeg CPU (buildVideo) và kernel Kaggle (kaggle/render/run.py).
// Kernel chỉ nhận kết quả của file này (manifest) nên hai đường cắt cảnh giống hệt nhau.
// Có EDL (Film Editor, kênh chuyện đời — spec §7.1) thì máy quay/chuyển cảnh của SHOT ĐẦU mỗi ảnh lấy từ EDL
// thay cho `MOTIONS` xoay vòng/`FADE` cứng; các shot sau trong cùng ảnh vẫn giữ nguyên hành vi xoay vòng/QUICK_CUT
// hôm nay (ranh giới chuyển cảnh của Editor là RANH ẢNH, không phải ranh shot phụ trong ảnh).
import { createHash } from "node:crypto";
import type { Edl, EdlShot } from "@/lib/crew/edl";
import { DEFAULT_SHOT_ZOOM, shotIdOf } from "@/lib/crew/edl";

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
/** Zoom tối đa của chuyển động máy quay — thấp để không phóng ảnh nguồn (chỉ ~1MP) quá tay gây mờ. Nguồn
 * duy nhất là `DEFAULT_SHOT_ZOOM` (`@/lib/crew/edl`) — `defaultEdl("chuyen-doi")` dùng CHUNG hằng này cho
 * máy quay mặc định, không khai một số `0.06` riêng (tránh lệch khi sửa một bên quên sửa bên kia). */
export const ZOOM = DEFAULT_SHOT_ZOOM;
export const MOTIONS = ["in", "left", "out", "right", "up", "in"] as const;
export type Motion = (typeof MOTIONS)[number];

/** Khung máy ảo trên cùng 1 ảnh (phần trăm cạnh ảnh): toàn → trung → cận (mặt thường ở nửa trên, giữa) → trung lệch. */
export type ShotFrame = { x: number; y: number; w: number };

/** Kiểu hoà cảnh ffmpeg (`xfade`) cho shot: `fade` = crossfade hiện tại; `dip_black` = qua đen (Film Editor, chuyện đời). */
export type ShotFx = "fade" | "dip_black";

export type PlannedShot = {
  image: number; k: number; seconds: number; action: boolean; motion: Motion; frame: ShotFrame | undefined; fade: number; fx: ShotFx;
  /** Lượng zoom tối đa của cảnh (so với z=1); mặc định hằng `ZOOM`. EDL `hold` = 0 (máy quay đứng yên, không zoom). */
  zoom: number;
  grade?: EdlShot["grade"];
};

export type ShotPlanInput = {
  scenes: { start: number; end: number }[];
  /** Cảnh i là cảnh hành động (cắt nhanh hơn). */
  actions: boolean[];
  shotSeconds?: number;
  frames?: ShotFrame[];
  /** Bản dựng Film Editor (spec §7.1, chuyện đời) — có thì shot ĐẦU của mỗi ảnh lấy máy quay/chuyển cảnh từ đây. */
  edl?: Edl;
};

/** Máy quay EDL (`push_in|pull_out|pan_left|pan_right|tilt_up|hold`) → `Motion` renderer hiện có + lượng zoom. */
const CAMERA_MOVE_TO_MOTION: Record<EdlShot["camera"]["move"], Motion> = {
  hold: "in",
  push_in: "in",
  pull_out: "out",
  pan_left: "left",
  pan_right: "right",
  tilt_up: "up",
};

/** Làm tròn sai số dấu phẩy động của phép trừ (vd `1.06-1.0 = 0.06000000000000005`) — giữ nguyên độ chính xác EDL cần (4 chữ số thập phân đủ cho biên zoom kênh ≤ 0.001). */
const ZOOM_ROUNDING = 1e4;

/** `hold` = máy quay đứng yên (zoom 0, theo quyết định Task 7); các đường khác lấy đúng biên EDL đã kẹp theo kênh. */
function zoomOfCamera(camera: EdlShot["camera"]): number {
  if (camera.move === "hold") return 0;
  return Math.round(Math.abs(camera.zoomTo - camera.zoomFrom) * ZOOM_ROUNDING) / ZOOM_ROUNDING;
}

/** `fade` (giây hoà vào shot này) theo `transitionIn` của EDL: `cut` = cắt thẳng (0), `crossfade`/`dip_black` = đúng số giây Editor chọn. */
function fadeOfTransition(transitionIn: EdlShot["transitionIn"]): number {
  return transitionIn.type === "cut" ? 0 : transitionIn.seconds;
}

/** `fx` ffmpeg của shot theo `transitionIn.type`: chỉ `dip_black` đổi kiểu hoà; còn lại (`cut`/`crossfade`) vẫn dùng `fade` (cắt thẳng không hoà, đã xử lý ở `fadesToNext`). */
function fxOfTransition(transitionIn: EdlShot["transitionIn"]): ShotFx {
  return transitionIn.type === "dip_black" ? "dip_black" : "fade";
}

/** `fade` mặc định hôm nay (không EDL): có khung máy ảo (`frames`) thì shot phụ (k>0) chuyển rất nhanh (`QUICK_CUT`), còn lại `FADE`. */
function defaultFade(hasFrames: boolean, k: number): number {
  return hasFrames && k > 0 ? QUICK_CUT : FADE;
}

/** Mỗi ảnh (1 scene) tách thành nhiều cảnh ~`shotSeconds` với kiểu máy quay khác nhau. */
export function planLongShots(o: ShotPlanInput): PlannedShot[] {
  const edlByShotId = new Map(o.edl?.shots.map((shot) => [shot.shotId, shot]));
  return o.scenes.flatMap((sc, i) => {
    const action = o.actions[i] ?? false;
    const n = Math.max(1, Math.round((sc.end - sc.start) / (action ? ACTION_SHOT_SECONDS : o.shotSeconds ?? SHOT_SECONDS)));
    const len = (sc.end - sc.start) / n;
    const edlShot = edlByShotId.get(shotIdOf(i));
    return Array.from({ length: n }, (_, k): PlannedShot => {
      // Ranh giới chuyển cảnh của Editor là RANH ẢNH (k===0): chỉ shot đầu của ảnh đổi theo EDL, shot phụ sau giữ nguyên xoay vòng/QUICK_CUT.
      const fromEdl = edlShot && k === 0;
      // Shot ĐẦU TIÊN của toàn bộ kế hoạch (i===0, k===0) không có cảnh trước để hoà vào — `buildTimeline`
      // luôn bỏ `fadeInFrames` của nó (j>0 mới xét) nên giá trị `fade` không được dùng tới; vẫn phải giữ hằng
      // `FADE` như hành vi hôm nay (không đọc `transitionIn` EDL ở đây) để `defaultEdl(…, "chuyen-doi")` tái
      // tạo được CHÍNH XÁC cùng mảng `PlannedShot[]` như không có EDL (bắt buộc cho test deep-equal Task 7).
      const isVeryFirstShot = i === 0 && k === 0;
      return {
        image: i, k, seconds: len, action,
        motion: fromEdl ? CAMERA_MOVE_TO_MOTION[edlShot.camera.move] : MOTIONS[(i * 2 + k) % MOTIONS.length],
        // Shot đầu của ảnh = toàn cảnh; các shot sau đổi khung, chuyển nhanh như máy quay đổi góc.
        frame: o.frames ? o.frames[k === 0 ? 0 : 1 + ((k - 1 + i) % (o.frames.length - 1))] : undefined,
        fade: fromEdl && !isVeryFirstShot ? fadeOfTransition(edlShot.transitionIn) : defaultFade(Boolean(o.frames), k),
        fx: fromEdl ? fxOfTransition(edlShot.transitionIn) : "fade",
        zoom: fromEdl ? zoomOfCamera(edlShot.camera) : ZOOM,
        ...(edlShot?.grade && edlShot.grade !== "neutral" ? { grade: edlShot.grade } : {}),
      };
    });
  });
}

/** Cảnh j có crossfade sang cảnh j+1 không: không ở cuối nhóm và không phải cảnh cuối. */
export const fadesToNext = (j: number, count: number) => j % GROUP_SIZE !== GROUP_SIZE - 1 && j !== count - 1;

const EDL_CACHE_TAG_HASH_CHARS = 8;

/**
 * Hậu tố ổn định theo NỘI DUNG của `edl` (8 ký tự sha1) để ghép vào tên file dựng CPU (`vtag`, render.ts
 * `buildVideo`) — EDL đổi (vòng sửa, Film Editor chạy lại…) phải đổi tên file, nếu không `once()` thấy
 * clip cũ CÙNG TÊN đã tồn tại và dùng lại, giữ nguyên máy quay/chuyển cảnh SAI của EDL trước (stale cache).
 * Không có EDL → "" (giữ đúng tên file hôm nay, không đổi cache của video chưa có Film Editor).
 */
export function edlCacheTag(edl: Edl | undefined): string {
  if (!edl) return "";
  const hash = createHash("sha1").update(JSON.stringify(edl)).digest("hex").slice(0, EDL_CACHE_TAG_HASH_CHARS);
  return `-e${hash}`;
}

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
  /** Lượng zoom tối đa của cảnh (`PlannedShot.zoom`) — kernel Kaggle đọc field này thay hằng `ZOOM` khi có EDL. */
  zoom: number;
  /** Kiểu hoà cảnh của phần `fadeInFrames` nói trên (`PlannedShot.fx`) — `dip_black` kernel/ffmpeg CPU qua đen thay crossfade thẳng. */
  transition: ShotFx;
  /** Tông màu EDL của cảnh (`PlannedShot.grade`, khác "neutral") — kernel áp lên ảnh nguồn của cảnh TRƯỚC khi crossfade (CPU: grade nằm trong file cảnh). Không có field = không đổi màu. */
  grade?: NonNullable<EdlShot["grade"]>;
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
      zoom: sh.zoom,
      transition: sh.fx,
      ...(sh.grade ? { grade: sh.grade } : {}),
    })),
  };
}
