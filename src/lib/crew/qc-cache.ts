import { createHash } from "node:crypto";
import type { DirectorShot, Edl } from "./edl";
import type { QcWindowVerdict } from "./qc-types";
import type { Cue } from "../../../pipeline/text";

/** Tăng khi đổi prompt/chuẩn chấm QC hoặc cách dựng hình ảnh hưởng điểm — vô hiệu mọi kết quả đã cache. */
export const QC_CACHE_VERSION = 1;

/** Tiền tố khoá app_settings (cùng họ `render_cache:` với kết quả AI khác của pipeline). */
export const QC_CACHE_PREFIX = "render_cache:qc-window";

export type QcWindowKeyInput = {
  videoId: number;
  window: { from: number; to: number };
  /** Ngữ cảnh kênh + ngưỡng + tiêu chí đưa cho QC AI — đổi tiêu chí/ngưỡng thì chấm lại. */
  context: string;
  edl: Edl;
  shots: DirectorShot[];
  cues: Cue[];
  /** Độ dài cold open đứng trước narration trong file (giây); 0 nếu không có. */
  coldSeconds: number;
  /** Shot đã vẽ lại ảnh trong vòng sửa (shotId → ghi chú) — ảnh đổi mà EDL không đổi vẫn phải chấm lại cửa sổ chứa nó. */
  redrawn?: ReadonlyMap<string, string>;
};

const overlaps = (aFrom: number, aTo: number, bFrom: number, bTo: number) => aTo > bFrom && aFrom < bTo;
const sha = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

/**
 * Khoá cache kết quả chấm MỘT cửa sổ QC. Ổn định giữa các lượt chạy Actions vì chỉ dựa vào nội dung quyết định hình/tiếng của
 * cửa sổ (shot + EDL của shot đó, nhạc/sfx chạm cửa sổ, lời kể trong cửa sổ, ngữ cảnh/tiêu chí, shot vẽ lại), KHÔNG dựa vào
 * đường dẫn/mtime/byte của file mp4 (mỗi lượt render ra file khác byte). Vá EDL một shot chỉ đổi khoá các cửa sổ chứa shot đó.
 */
export function qcWindowKey(i: QcWindowKeyInput): string {
  const { window, coldSeconds } = i;
  const narrationFrom = window.from - coldSeconds;
  const narrationTo = window.to - coldSeconds;
  const shots = i.shots.filter((shot) => overlaps(shot.start, shot.end, narrationFrom, narrationTo));
  const ids = new Set(shots.map((shot) => shot.id));
  const edlShots = i.edl.shots.filter((shot) => ids.has(shot.shotId));
  const musicSfx = {
    music: i.edl.music.filter((m) => overlaps(m.from, m.to, narrationFrom, narrationTo)),
    sfx: i.edl.sfx.filter((e) => overlaps(e.at, e.at + e.duration, narrationFrom, narrationTo)),
  };
  const cues = i.cues.filter((cue) => overlaps(cue.start, cue.end, narrationFrom, narrationTo)).map((cue) => [cue.start, cue.end, cue.text]);
  const redrawn = [...(i.redrawn ?? [])].filter(([id]) => ids.has(id)).sort(([a], [b]) => a.localeCompare(b));
  const cold = window.from < coldSeconds ? i.edl.coldOpen : null;
  const digest = sha({ v: QC_CACHE_VERSION, window, context: sha(i.context), shots, edlShots, musicSfx, cues, redrawn, cold, coldSeconds });
  return `${QC_CACHE_PREFIX}/${i.videoId}/${digest.slice(0, 32)}`;
}

/**
 * Kết quả chấm có đáng lưu không: có ít nhất một điểm thật (rỗng/toàn null thường là lỗi ngầm — chấm lại lần sau), và không có lỗi
 * `visualMatch` (lỗi này kéo theo vẽ lại ảnh mà EDL không đổi → khoá không thấy ảnh mới, lưu qua lượt chạy sau sẽ trả kết quả cũ).
 */
export function worthCaching(verdict: QcWindowVerdict): boolean {
  if (verdict.issues.some((issue) => issue.criterion === "visualMatch")) return false;
  return Object.values(verdict.scores).some((score) => typeof score === "number" && Number.isFinite(score));
}
