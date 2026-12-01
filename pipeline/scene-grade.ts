// Máy quay/tông màu EDL — file THUẦN (không AI/DB/fs), để `scene-art.ts`/`scene-card.ts`/`scene-map.ts` dùng
// được mà không kéo theo `pipeline/history-transitions.ts` (file đó gọi Film Editor AI + ghi crew_jobs/DB).
// `history-transitions.ts` re-export lại `cameraFilter`/`gradeFilter` từ đây cho đúng hợp đồng Task 6 brief.
import type { Grade } from "@/lib/crew/channel-style";
import type { Edl, EdlShot } from "@/lib/crew/edl";
import type { Shot } from "@/lib/story/storyboard";

const SEPIA_WARM = "colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131,eq=contrast=1.08:brightness=-0.03";
const SEPIA_COLD = "colorchannelmixer=.393:.669:.289:0:.349:.586:.268:0:.372:.434:.231,eq=contrast=1.05:brightness=-0.02:saturation=0.9";
const GRADE_NIGHT = "eq=contrast=1.1:brightness=-0.12:saturation=0.75,colorbalance=rs=-0.05:gs=0.02:bs=0.08";
const GRADE_FIRE = "eq=contrast=1.1:brightness=0.0:saturation=1.15,colorbalance=rs=0.12:gs=0.02:bs=-0.08";

/** Tông màu mỗi `Grade` — `sepia_warm` giữ ĐÚNG chuỗi SEPIA hiện tại (chủ kênh: lịch sử phải trầm). `neutral` = không áp màu (chuỗi rỗng, bên gọi tự bỏ qua). */
const GRADE_FILTERS: Record<Grade, string> = {
  sepia_warm: SEPIA_WARM,
  sepia_cold: SEPIA_COLD,
  night: GRADE_NIGHT,
  fire: GRADE_FIRE,
  neutral: "",
};

/** Chuỗi filter ffmpeg của một tông màu; `neutral` trả chuỗi rỗng — bên gọi lọc bỏ trước khi `join(",")`. */
export function gradeFilter(grade: Grade): string {
  return GRADE_FILTERS[grade];
}

const CAMERA_HOLD_ZOOM = "1.02";
/** `x`/`y` giữ ảnh ở giữa khung khi máy quay chỉ đứng yên hoặc chỉ đẩy (không lia ngang/dọc). */
const CENTER_X = "x='(iw-iw/zoom)/2'";
const CENTER_Y = "y='(ih-ih/zoom)/2'";
/** Khung/giây hình dựng cảnh lịch sử — khớp `ART_FPS`/`MAP_FPS`/`CARD_FPS` (đều 25) để một cảnh ghép camera không lệch khung so với renderer. */
const RENDER_FPS = 25;

/** `z` đổi dần từ `from` → `to` trong `frames` khung; hai giá trị bằng nhau thì giữ hằng số (tránh biểu thức vô ích). */
function zoomExpr(from: number, to: number, frames: number): string {
  return from === to ? String(to) : `'${from}+${(to - from).toFixed(4)}*on/${frames}'`;
}

/** `x`/`y`/`z` theo đúng đường máy quay — dùng chung cho cả hai chế độ (ảnh tĩnh và nguồn động); chỉ khác ở `d`. */
function panExpr(move: EdlShot["camera"]["move"], zoom: string, frames: number): string {
  if (move === "pan_left") return `z=${zoom}:x='(iw-iw/zoom)*(1-on/${frames})':${CENTER_Y}`;
  if (move === "pan_right") return `z=${zoom}:x='(iw-iw/zoom)*on/${frames}':${CENTER_Y}`;
  if (move === "tilt_up") return `z=${zoom}:${CENTER_X}:y='(ih-ih/zoom)*(1-on/${frames})'`;
  return `z=${zoom}:${CENTER_X}:${CENTER_Y}`;
}

/**
 * Chuỗi `zoompan` máy quay cho NGUỒN TĨNH (một ảnh lặp lại, vd tranh tư liệu ở `scene-art.ts`): `d=frames` giữ
 * MỘT khung vào rồi lặp ra `frames` khung — đúng cho ảnh tĩnh, nhưng SAI cho nguồn đang đổi khung mỗi giây hình
 * (card/map) vì zoompan chỉ đọc khung-vào ĐẦU TIÊN rồi lặp mãi khung đó (đứng hình ở khung 0, stdin tồn đọng
 * → EPIPE) — nguồn động PHẢI dùng `cameraFilterContinuous` (d=1). `hold` giữ ĐÚNG hằng số `z=1.02` của renderer
 * hiện tại (không đọc `zoomFrom`/`zoomTo` — máy quay đứng yên không có khái niệm đẩy/lia).
 */
export function cameraFilter(camera: EdlShot["camera"], frames: number, w: number, h: number): string {
  const common = `d=${frames}:s=${w}x${h}:fps=${RENDER_FPS}`;
  if (camera.move === "hold") return `zoompan=z=${CAMERA_HOLD_ZOOM}:${CENTER_X}:${CENTER_Y}:${common}`;
  const zoom = zoomExpr(camera.zoomFrom, camera.zoomTo, frames);
  return `zoompan=${panExpr(camera.move, zoom, frames)}:${common}`;
}

/**
 * Chuỗi `zoompan` máy quay cho NGUỒN ĐANG ĐỔI KHUNG MỖI GIÂY HÌNH (card: `drawtext`/`drawbox` theo `t`; map:
 * overlay cảnh động) — `d=1` đọc MỘT khung vào cho MỘT khung ra (không lặp, không đứng hình, không làm ffmpeg
 * ở đầu kia (map) tồn đọng ống RGBA thô). Công thức zoom/pan giống `cameraFilter` (cùng `on`/`frames`).
 */
export function cameraFilterContinuous(camera: EdlShot["camera"], frames: number, w: number, h: number): string {
  const common = `d=1:s=${w}x${h}:fps=${RENDER_FPS}`;
  if (camera.move === "hold") return `zoompan=z=${CAMERA_HOLD_ZOOM}:${CENTER_X}:${CENTER_Y}:${common}`;
  const zoom = zoomExpr(camera.zoomFrom, camera.zoomTo, frames);
  return `zoompan=${panExpr(camera.move, zoom, frames)}:${common}`;
}

/** Máy quay/tông màu EDL truyền xuống một cách dựng cảnh — thiếu (không override) thì renderer tự giữ hành vi mặc định hôm nay. */
export type EdlStyle = { camera?: EdlShot["camera"]; grade?: Grade };

function cameraEquals(a: EdlShot["camera"], b: EdlShot["camera"]): boolean {
  return a.move === b.move && a.zoomFrom === b.zoomFrom && a.zoomTo === b.zoomTo;
}

/**
 * Cảnh TRANH (`art`) hôm nay LUÔN có máy quay + tông sepia (không có khái niệm "tắt") nên luôn áp theo EDL.
 * Cảnh THẺ/BẢN ĐỒ hôm nay KHÔNG có máy quay/tông màu nào — chỉ áp khi Film Editor THỰC SỰ đổi khác giá trị
 * `defaultEdl` (AI tạo ra lựa chọn mới), để video dựng mặc định (chưa chạy AI hoặc AI lỗi) ra ĐÚNG như trước
 * Task 6 (không tự nhiên có zoompan/sepia mới trên thẻ/bản đồ).
 */
export function styleOverrideFor(edlShot: EdlShot, baselineShot: EdlShot, kind: Shot["kind"]): EdlStyle {
  if (kind === "art") return { camera: edlShot.camera, grade: edlShot.grade };
  const sameCamera = cameraEquals(edlShot.camera, baselineShot.camera);
  const sameGrade = edlShot.grade === baselineShot.grade;
  return { camera: sameCamera ? undefined : edlShot.camera, grade: sameGrade ? undefined : edlShot.grade };
}

/** `styleOverrideFor` cho mọi shot của một `Edl`, so với `baseline` (thường là `defaultEdl` của cùng `shots`). */
export function styleOverridesFor(edl: Edl, baseline: Edl, shots: Shot[]): EdlStyle[] {
  return edl.shots.map((shot, i) => styleOverrideFor(shot, baseline.shots[i], shots[i].kind));
}
