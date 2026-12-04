// Prompt + schema của Film Editor (spec §7.1): AI nhận shot của đạo diễn + lời kể theo câu, trả bản dựng
// (EDL) — KHÔNG đổi lời kể, không đổi mốc shot. File thuần, không I/O; `pipeline/crew/film-editor.ts` gọi AI
// bằng các prompt này rồi kẹp kết quả qua `edl.ts`/`edl-clamp.ts`.
import { z } from "zod";
import type { Cue } from "@/../pipeline/text";
import { CHANNEL_STYLE, type ChannelId } from "../channel-style";
import { edlSchema, type DirectorShot } from "../edl";
import type { QcIssue } from "../qc-types";

/**
 * Schema LỎNG cho một shot AI trả về (field nào cũng tuỳ chọn, cho phép field lạ qua `passthrough`) — khác
 * `edlSchema.shape.shots` (chặt, dùng cho EDL đã kẹp xong). Một field sai/thiếu không được làm rớt (zod ném,
 * mất nguyên cửa sổ/lượt sửa) — để `clampEdl`/`clampEdlShots` tự sửa field đó về mặc định như mọi field khác.
 */
const looseShotSchema = z
  .object({
    shotId: z.string(),
    emotion: z.string().optional(),
    pace: z.string().optional(),
    camera: z.object({ move: z.string().optional(), zoomFrom: z.number().optional(), zoomTo: z.number().optional() }).passthrough().optional(),
    transitionIn: z.object({ type: z.string().optional(), seconds: z.number().optional() }).passthrough().optional(),
    grade: z.string().optional(),
    emphasis: z.array(z.string()).optional(),
  })
  .passthrough();

const looseMusicSegmentSchema = z
  .object({
    from: z.number().optional(),
    to: z.number().optional(),
    mood: z.string().optional(),
    gain: z.number().optional(),
    swellAt: z.array(z.number()).optional(),
    dropAt: z.array(z.number()).optional(),
  })
  .passthrough();

const looseSfxEventSchema = z
  .object({
    type: z.string().optional(),
    at: z.number().optional(),
    duration: z.number().optional(),
    gain: z.number().optional(),
  })
  .passthrough();

/** Một lượt cửa sổ chỉ được trả shot/nhạc/sfx — mở đầu (`coldOpen`) và ghi chú (`notes`) xin ở lượt riêng (toàn video). */
export const filmEditorFragmentSchema = z.object({
  shots: z.array(looseShotSchema).optional().default([]),
  music: z.array(looseMusicSegmentSchema).optional().default([]),
  sfx: z.array(looseSfxEventSchema).optional().default([]),
});
export type FilmEditorFragment = z.infer<typeof filmEditorFragmentSchema>;

/** Lượt riêng cuối cùng: mở đầu trailer + ghi chú biên tập, dựa trên tóm tắt toàn video (không cần đọc lại từng cửa sổ). */
export const filmEditorFinalSchema = z.object({
  coldOpen: edlSchema.shape.coldOpen,
  notes: z.string(),
});
export type FilmEditorFinal = z.infer<typeof filmEditorFinalSchema>;

/** Vòng sửa theo lỗi QC: AI chỉ trả lại các shot bị nêu lỗi, không đụng shot/nhạc/sfx khác. */
export const filmEditorPatchSchema = z.object({ shots: z.array(looseShotSchema).optional().default([]) });
export type FilmEditorPatch = z.infer<typeof filmEditorPatchSchema>;

const CHANNEL_MOOD_NOTE: Record<ChannelId, string> = {
  "lich-su": "Lịch sử: trầm, giấy cũ sepia, khói/mực; nhịp vừa; KHÔNG châm biếm, KHÔNG đùa cợt sự kiện.",
  "chuyen-doi": "Chuyện đời: giữ khuôn hình tĩnh cho lời kể. Chia music theo chuyển biến tâm lý: calm (yên), tension (căng thẳng), elegy (mất mát), hope (nhẹ nhõm). Bỏ trống nhạc ở khoảng cần im lặng. Đặt SFX đúng lúc lời kể xác nhận có nguồn tiếng trong cảnh; không thêm tiếng chỉ để lấp nền.",
};

/** Liệt kê biên phong cách kênh từ `CHANNEL_STYLE` (không chép tay số liệu — đổi hằng số ở `channel-style.ts` thì prompt tự theo). */
function styleRules(channel: ChannelId): string {
  const style = CHANNEL_STYLE[channel];
  const pace = Object.entries(style.paceSeconds)
    .map(([name, [min, max]]) => `${name}=${min}-${max}s`)
    .join(", ");
  const coldOpen =
    channel === "lich-su" ? `Mở đầu trailer ${style.coldOpenSeconds[0]}-${style.coldOpenSeconds[1]}s, ghép từ các shot ấn tượng nhất.` : "Kênh này không có mở đầu trailer.";
  return [
    `${CHANNEL_MOOD_NOTE[channel]}`,
    `Chuyển cảnh được dùng: ${style.transitions.join(", ")}. Tối đa ${style.maxNonCutPerMinute} chuyển cảnh không-cut mỗi phút (thuộc ${style.cappedTransitions.join(", ")}), giây chuyển cảnh ≤ ${style.maxTransitionSeconds}s.`,
    `Zoom camera tối đa ${style.maxZoom}. Tông màu (grade) được dùng: ${style.grades.join(", ")}.`,
    `Nhịp cảnh (pace, giây/shot): ${pace}.`,
    `SFX được dùng: ${style.sfx.join(", ")}.`,
    coldOpen,
  ].join("\n");
}

const NARRATION_PREVIEW_CHARS = 80;

/** Lời kể một dòng che phủ khoảng [from,to) — ghép các cue chạm khoảng đó, cắt ngắn cho dễ đọc trong prompt. */
function narrationPreview(cues: Cue[], from: number, to: number): string {
  const text = cues
    .filter((cue) => cue.end > from && cue.start < to)
    .map((cue) => cue.text)
    .join(" ")
    .trim();
  return text.length > NARRATION_PREVIEW_CHARS ? `${text.slice(0, NARRATION_PREVIEW_CHARS)}…` : text;
}

/** Một dòng mô tả shot cho AI đọc — không lộ field nội bộ (`route`/`places`…) để prompt ngắn, đủ dùng. */
function describeShot(shot: DirectorShot): string {
  const kind = shot.kind ? ` loại=${shot.kind}` : "";
  return `${shot.id} [${shot.start}-${shot.end}s]${kind}`;
}

function cuesBlock(cues: Cue[]): string {
  return cues.map((cue) => `[${cue.start}-${cue.end}s] ${cue.text}`).join("\n");
}

const LESSONS_EMPTY_NOTE = "(chưa có bài học nào)";

function lessonsBlock(lessons: string): string {
  return lessons.trim() ? lessons : LESSONS_EMPTY_NOTE;
}

/** Đầu vào một lượt cửa sổ ~10 phút: `[from,to)` là biên giây CHÍNH của cửa sổ (nhạc/sfx phải nằm trong biên này); shot của cửa sổ (AI chỉ được trả đúng các shot này) + shot/lời kể lân cận làm ngữ cảnh (chỉ để đọc, không trả lại). */
export type FilmEditorWindowInput = {
  channel: ChannelId;
  lessons: string;
  cues: Cue[];
  from: number;
  to: number;
  windowShots: DirectorShot[];
  contextShots: DirectorShot[];
};

/** Prompt một cửa sổ — trả fragment EDL (shots/music/sfx) chỉ cho `windowShots`, nhạc/sfx trong biên `[from,to)`. */
export function filmEditorWindowPrompt({ channel, lessons, cues, from, to, windowShots, contextShots }: FilmEditorWindowInput) {
  const windowIds = windowShots.map((shot) => shot.id);
  return {
    system: `Bạn là Film Editor (dựng phim) cho kênh YouTube tiếng Việt. Bạn KHÔNG viết hay sửa lời kể, KHÔNG đổi mốc giây của shot — chỉ chọn camera, chuyển cảnh, tông màu, nhạc, SFX. Trả đúng JSON theo schema, "shots" CHỈ gồm các shotId: ${windowIds.join(", ")}. "music"/"sfx" CHỈ đặt trong khoảng [${from}, ${to}) giây — ngoài khoảng này do cửa sổ khác dựng.`,
    prompt: `${styleRules(channel)}

Bài học từ Sổ kinh nghiệm cho vai Film Editor:
${lessonsBlock(lessons)}

Cửa sổ dựng này: từ ${from}s đến ${to}s (giây tuyệt đối của cả video). "music"/"sfx" CHỈ được đặt trong khoảng [${from}, ${to}) — không lấn qua cửa sổ khác.

Lời kể theo câu trong cửa sổ này (có thể lố 30s hai đầu để lấy ngữ cảnh):
${cuesBlock(cues)}

Shot của đạo diễn CẦN DỰNG (trả "shots" cho đúng các shot này, đủ không thiếu không thừa):
${windowShots.map(describeShot).join("\n")}

Shot lân cận chỉ để biết mạch phim (KHÔNG trả lại trong "shots"):
${contextShots.map(describeShot).join("\n") || "(không có)"}

Với mỗi shot: chọn emotion/pace/camera/transitionIn/grade/emphasis phù hợp cảm xúc đoạn lời kể đó.`,
  };
}

/** Đầu vào lượt cuối: mở đầu trailer (chỉ lịch sử) + ghi chú biên tập, dựa trên tóm tắt toàn video. */
export type FilmEditorColdOpenInput = {
  channel: ChannelId;
  lessons: string;
  shots: DirectorShot[];
  cues: Cue[];
};

/** Prompt lượt cuối — tóm tắt toàn video (id, mốc giây, loại, một dòng lời kể) rồi xin mở đầu trailer + ghi chú. */
export function filmEditorColdOpenPrompt({ channel, lessons, shots, cues }: FilmEditorColdOpenInput) {
  const summary = shots.map((shot) => `${describeShot(shot)}: ${narrationPreview(cues, shot.start, shot.end)}`).join("\n");
  return {
    system: `Bạn là Film Editor chốt mở đầu trailer và ghi chú biên tập cho một video đã dựng xong các shot. KHÔNG đổi lời kể, chỉ chọn trong các shot đã có.`,
    prompt: `${styleRules(channel)}

Bài học từ Sổ kinh nghiệm cho vai Film Editor:
${lessonsBlock(lessons)}

Toàn bộ shot của video (mỗi dòng: mã, mốc giây, loại, một dòng lời kể):
${summary}

Chọn "coldOpen" (mở đầu trailer, nếu kênh có) từ các shotId trên, và viết "notes" (1-2 câu) tóm tắt quyết định dựng phim đáng chú ý nhất.`,
  };
}

/** Đầu vào vòng sửa: chỉ các shot bị QC nêu lỗi + lời kể quanh đó — các shot/đoạn khác giữ nguyên, không gửi AI. */
export type FilmEditorPatchInput = {
  channel: ChannelId;
  lessons: string;
  issues: QcIssue[];
  shots: DirectorShot[];
  cues: Cue[];
};

function describeIssue(issue: QcIssue): string {
  const shotIds = issue.shotIds?.length ? ` (shot: ${issue.shotIds.join(", ")})` : "";
  return `[${issue.at}-${issue.until}s] ${issue.criterion}/${issue.severity}${shotIds}: ${issue.note} — gợi ý: ${issue.suggestion}`;
}

/** Prompt vòng sửa — trả "shots" CHỈ cho các shot bị nêu lỗi, giữ đúng shotId, không đổi shot khác. */
export function filmEditorPatchPrompt({ channel, lessons, issues, shots, cues }: FilmEditorPatchInput) {
  const shotIds = shots.map((shot) => shot.id);
  return {
    system: `Bạn là Film Editor sửa EDL theo lỗi QC. Chỉ trả "shots" cho đúng các shotId: ${shotIds.join(", ")}. KHÔNG đổi lời kể, KHÔNG đổi mốc giây shot, KHÔNG thêm shot khác.`,
    prompt: `${styleRules(channel)}

Bài học từ Sổ kinh nghiệm cho vai Film Editor:
${lessonsBlock(lessons)}

Lỗi QC cần sửa:
${issues.map(describeIssue).join("\n")}

Lời kể quanh đoạn lỗi:
${cuesBlock(cues)}

Shot cần sửa lại (trả "shots" cho đúng các shot này):
${shots.map(describeShot).join("\n")}`,
  };
}
