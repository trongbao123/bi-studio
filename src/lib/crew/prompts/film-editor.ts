// Prompt + schema của Film Editor (spec §7.1): AI nhận shot của đạo diễn + lời kể theo câu, trả bản dựng
// (EDL) — KHÔNG đổi lời kể, không đổi mốc shot. File thuần, không I/O; `pipeline/crew/film-editor.ts` gọi AI
// bằng các prompt này rồi kẹp kết quả qua `edl.ts`/`edl-clamp.ts`.
import { z } from "zod";
import type { Cue } from "@/../pipeline/text";
import { CHANNEL_STYLE, type ChannelId, type ChannelStyle } from "../channel-style";
import { CrewPromptKey } from "@/lib/prompts/enums/CrewPromptKey.enum";
import { promptText } from "@/lib/prompts/store";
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

/** Kênh có mở đầu trailer. */
const CHANNEL_HISTORY = "lich-su" as ChannelId; // clean-scan-allow: id kênh là union ngoài phạm vi slice, gán một lần

/** Khoá ghi chú mood theo kênh. */
const CHANNEL_MOOD_KEY: Record<ChannelId, CrewPromptKey> = {
  "lich-su": CrewPromptKey.FilmMoodLichSu,
  "chuyen-doi": CrewPromptKey.FilmMoodChuyenDoi,
};

/** Dòng nhịp cảnh: `tên=min-maxs` cho từng mức pace của kênh. */
function paceSummary(style: ChannelStyle): string {
  const entries = Object.entries(style.paceSeconds);
  const parts = entries.map(([name, [min, max]]) => `${name}=${min}-${max}s`);
  const summary = parts.join(", ");

  return summary;
}

/** Dòng mở đầu trailer: kênh lịch sử có biên giây, kênh khác báo không có. */
function coldOpenRule(channel: ChannelId, style: ChannelStyle): string {
  if (channel !== CHANNEL_HISTORY) {
    return promptText(CrewPromptKey.FilmStyleNoColdOpen);
  }

  const [min, max] = style.coldOpenSeconds;
  const rule = promptText(CrewPromptKey.FilmStyleColdOpen, { min: String(min), max: String(max) });

  return rule;
}

/** Liệt kê biên phong cách kênh từ `CHANNEL_STYLE` (không chép tay số liệu — đổi hằng số ở `channel-style.ts` thì prompt tự theo). */
function styleRules(channel: ChannelId): string {
  const style = CHANNEL_STYLE[channel];
  const mood = promptText(CHANNEL_MOOD_KEY[channel]);
  const transitionVars = {
    transitions: style.transitions.join(", "),
    max_non_cut: String(style.maxNonCutPerMinute),
    capped: style.cappedTransitions.join(", "),
    max_seconds: String(style.maxTransitionSeconds),
  };
  const zoomVars = { zoom: String(style.maxZoom), grades: style.grades.join(", ") };
  const paceVars = { pace: paceSummary(style) };
  const sfxVars = { sfx: style.sfx.join(", ") };
  const transitions = promptText(CrewPromptKey.FilmStyleTransitions, transitionVars);
  const zoomGrades = promptText(CrewPromptKey.FilmStyleZoomGrades, zoomVars);
  const pace = promptText(CrewPromptKey.FilmStylePace, paceVars);
  const sfx = promptText(CrewPromptKey.FilmStyleSfx, sfxVars);
  const coldOpen = coldOpenRule(channel, style);
  const rules = [mood, transitions, zoomGrades, pace, sfx, coldOpen].join("\n");

  return rules;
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

/** Ghi chú khi không có shot lân cận nào làm ngữ cảnh. */
const NO_CONTEXT_SHOTS = "(không có)";

/** Khối bài học; chưa có bài học thì dùng ghi chú rỗng từ kho prompt. */
function lessonsBlock(lessons: string): string {
  if (lessons.trim()) {
    return lessons;
  }

  const emptyNote = promptText(CrewPromptKey.FilmLessonsEmpty);

  return emptyNote;
}

/** Các shot nối từng dòng mô tả; rỗng thì dùng ghi chú "(không có)". */
function shotsBlock(shots: DirectorShot[], emptyNote = ""): string {
  const lines = shots.map(describeShot).join("\n");

  return lines || emptyNote;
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
  const systemVars = { shot_ids: windowIds.join(", "), from: String(from), to: String(to) };
  const promptVars = {
    style: styleRules(channel),
    lessons: lessonsBlock(lessons),
    from: String(from),
    to: String(to),
    cues: cuesBlock(cues),
    window_shots: shotsBlock(windowShots),
    context_shots: shotsBlock(contextShots, NO_CONTEXT_SHOTS),
  };
  const system = promptText(CrewPromptKey.FilmWindowSystem, systemVars);
  const prompt = promptText(CrewPromptKey.FilmWindowPrompt, promptVars);

  return { system, prompt };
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
  const system = promptText(CrewPromptKey.FilmColdOpenSystem);
  const prompt = promptText(CrewPromptKey.FilmColdOpenPrompt, { style: styleRules(channel), lessons: lessonsBlock(lessons), summary });

  return { system, prompt };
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
  const promptVars = {
    style: styleRules(channel),
    lessons: lessonsBlock(lessons),
    issues: issues.map(describeIssue).join("\n"),
    cues: cuesBlock(cues),
    shots: shotsBlock(shots),
  };
  const systemVars = { shot_ids: shotIds.join(", ") };
  const system = promptText(CrewPromptKey.FilmPatchSystem, systemVars);
  const prompt = promptText(CrewPromptKey.FilmPatchPrompt, promptVars);

  return { system, prompt };
}
