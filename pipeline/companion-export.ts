import { writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { textProvider } from "@/lib/ai";
import { loadManualEditorVideo } from "@/lib/crew/edl-draft";
import { ensureShortsTag } from "./clip-plan";
import { duration, ffmpeg, filterPath } from "./ffmpeg";
import { cuesForSegment, toAss, type Cue } from "./text";

export interface CompanionHighlight {
  start: number;
  end: number;
  title: string;
  cues: Cue[];
}

interface HighlightPlanInput {
  videoId: number;
  sourceAssetId: number;
  source: string;
  dir: string;
  title: string;
}

interface HighlightRenderInput {
  source: string;
  dir: string;
  parentTitle: string;
  highlight: CompanionHighlight;
}

const MIN_CLIP_SECONDS = 8;
const MAX_CLIP_SECONDS = 59;

const selectionSchema = z.object({
  selections: z.array(z.object({
    first: z.number().int().nonnegative(),
    last: z.number().int().nonnegative(),
    title: z.string().trim().min(1).max(80),
  })).min(3).max(4),
});

/** Cue IDs anchor every selection to the reviewed audio. Reject overlaps and repeated passages. */
export function resolveHighlightSelections(cues: Cue[], selections: z.infer<typeof selectionSchema>["selections"]): CompanionHighlight[] {
  const highlights: CompanionHighlight[] = [];
  for (const { first, last, title } of selections) {
    if (!cues[first] || !cues[last] || last < first) throw new Error("Phân đoạn Short ngoài lời đọc đã duyệt.");
    const passage = cues.slice(first, last + 1);
    const start = passage[0].start;
    const end = passage[passage.length - 1].end;
    if (end - start < MIN_CLIP_SECONDS || end - start > MAX_CLIP_SECONDS) throw new Error("Short cần một đoạn thoại trọn ý, từ 8 đến 59 giây.");
    const transcript = passage.map(cue => cue.text).join(" ");
    if (highlights.some(clip => (start < clip.end && end > clip.start) || clip.cues.map(cue => cue.text).join(" ") === transcript)) {
      throw new Error("Các Short trùng phân đoạn.");
    }
    highlights.push({ start, end, title, cues: passage });
  }
  return highlights;
}

/** Choose the batch together so a single editorial pass sees the complete story. */
export async function planCompanionHighlights(parent: HighlightPlanInput): Promise<CompanionHighlight[]> {
  const video = await loadManualEditorVideo(parent.videoId);
  const timeline = video?.source;
  if (video?.assetId !== parent.sourceAssetId) return [];
  const repaired = video.exportCaptions;
  let cues: Cue[];
  if (timeline?.assetId === parent.sourceAssetId) {
    cues = timeline.cues.map(cue => ({ ...cue, start: cue.start + timeline.bodyOffset, end: cue.end + timeline.bodyOffset }));
  } else if (repaired?.assetId === parent.sourceAssetId) {
    cues = repaired.cues;
  } else {
    return [];
  }
  const seconds = await duration(parent.source);
  if (!cues.length || cues.some((cue, i) => !cue.text.trim() || cue.start < 0 || cue.end <= cue.start || cue.end > seconds + 0.05 || (i > 0 && cue.start < cues[i - 1].start))) {
    return [];
  }
  const lines = cues.map((cue, i) => `${i} [${cue.start.toFixed(1)}–${cue.end.toFixed(1)}] ${cue.text}`);
  if (seconds < 3 * MIN_CLIP_SECONDS) return [];
  const plan = await textProvider().generateJson({
    task: "meta", tier: "quality", schema: selectionSchema,
    system: "Bạn là biên tập trailer. Chọn 3–4 đoạn độc lập, khác tình tiết, mỗi đoạn liên tục 8–59 giây. Mở thẳng bằng câu có sức nặng. Chọn xung đột, phát hiện hoặc bước ngoặt có thật; kết ở câu gợi tò mò. Với lịch sử, dùng bước ngoặt thật, không dựng drama. Trả chỉ số phụ đề đầu/cuối và tiêu đề tiếng Việt đúng sự kiện. Tránh tiết lộ kết cục.",
    prompt: [parent.title, ...lines].join("\n"),
  });
  try {
    return resolveHighlightSelections(cues, plan.selections);
  } catch {
    return [];
  }
}

export function companionMetadata(parentTitle: string, youtubeId: string, description: string, highlightTitle: string) {
  return { title: ensureShortsTag(highlightTitle), description: `Xem bản đầy đủ “${parentTitle}” trên kênh: https://youtu.be/${youtubeId}\n\n${description}`.slice(0, 5000) };
}

function wrapOverlay(text: string, columns: number): string {
  const lines: string[] = [];
  for (const word of text.trim().split(/\s+/)) {
    const previous = lines.at(-1);
    if (previous && previous.length + word.length + 1 <= columns) lines[lines.length - 1] += " " + word;
    else lines.push(word);
  }
  return lines.join("\n");
}

/** Preserve the horizontal composition, with a separate portrait-safe caption and title area. */
export async function renderCompanionHighlight({ source, dir, parentTitle, highlight }: HighlightRenderInput): Promise<string> {
  const seconds = highlight.end - highlight.start;
  if (!(seconds >= MIN_CLIP_SECONDS && seconds <= MAX_CLIP_SECONDS)) throw new Error("Thời lượng Short không hợp lệ.");
  const file = path.join(dir, "short.mp4");
  const subs = path.join(dir, "captions.ass");
  const heading = path.join(dir, "hook.txt");
  const cta = path.join(dir, "parent.txt");
  const cues = cuesForSegment(highlight.cues, highlight.start, highlight.end).map(cue => ({
    ...cue, text: cue.text.replace(/[{}\\]/g, ""),
  }));
  if (!cues.length) throw new Error("Short thiếu phụ đề.");
  await Promise.all([
    writeFile(subs, toAss(cues, { width: 720, height: 1280, fontSize: 44, marginV: 218, marginH: 48 })),
    writeFile(heading, wrapOverlay(highlight.title, 28)),
    writeFile(cta, wrapOverlay(`Xem bản đầy đủ trên kênh · ${parentTitle}`, 42)),
  ]);
  const font = filterPath(path.resolve("pipeline/fonts/BeVietnamPro-Bold.ttf"));
  const label = `fontfile='${font}':fontcolor=white:x=(w-text_w)/2:expansion=none`;
  const frame = [
    "scale=720:1280:force_original_aspect_ratio=decrease:force_divisible_by=2",
    "pad=720:1280:(ow-iw)/2:(oh-ih)/2:color=0x11131b", "setsar=1",
    `drawtext=${label}:textfile='${filterPath(heading)}':fontsize=38:y=300-text_h/2`,
    `drawtext=${label}:textfile='${filterPath(cta)}':fontsize=23:y=1110:enable='gte(t,${seconds - 4})'`,
    `ass='${filterPath(subs)}':fontsdir='${filterPath(path.resolve("pipeline/fonts"))}'`,
  ].join(",");
  // A quiet original pulse adds tension beneath the existing dialogue and score.
  const pulse = "aevalsrc=0.07*sin(2*PI*62*t)*exp(-8*mod(t\\,0.56)):s=48000";
  const mix = `[1:a]afade=t=in:d=0.35,afade=t=out:st=${seconds - 1}:d=1[bed];[0:a][bed]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.92:level=0[a]`;
  await ffmpeg(["-ss", String(highlight.start), "-i", source, "-f", "lavfi", "-i", pulse, "-t", String(seconds), "-vf", frame, "-filter_complex", mix,
    "-map", "0:v:0", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", file]);
  return file;
}
