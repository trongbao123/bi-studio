// Claude đạo diễn: biến kịch bản lịch sử thành danh sách cảnh (loại cảnh, máy quay, âm thanh, chữ), rồi đổi sang mốc
// thời gian theo giọng đọc. Mỗi loại cảnh có một renderer riêng (scene-map / scene-card / scene-art / scene-terrain).
import { z } from "zod";
import { sentences, type Cue } from "@/../pipeline/text";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { lessonsFor, withCrewLessons } from "@/lib/crew/lessons";
import { StoryPromptKey } from "@/lib/prompts/enums/StoryPromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import type { PromptPair } from "./prompts";

/** map = bản đồ phẳng + lính chibi · terrain = địa hình 3D · card = thẻ chữ · art = tranh tư liệu/minh hoạ. */
export type SceneKind = "map" | "terrain" | "card" | "art";
export type SceneSfx = "drum" | "shout" | "horn" | "fire" | "water";

/** Một cảnh do AI đạo diễn; `from`/`to` là chỉ số câu trong kịch bản (tính theo cue của giọng đọc). */
export type DirectedScene = {
  kind: SceneKind;
  from: number;
  to: number;
  title?: string;
  subtitle?: string;
  places?: string[];
  route?: string[];
  battles?: string[];
  artQuery?: string;
  artPrompt?: string;
  camera: "hold" | "push" | "pan";
  sfx: SceneSfx[];
};

/** Cảnh đã gắn mốc giây trên dòng thời gian video. */
export type Shot = DirectedScene & {
  terrainOverview?: boolean;
  start: number;
  end: number;
  /** Lời đọc của các câu cảnh này phủ (do bên dựng gắn vào) — để vẽ đúng chủ thể câu và có chữ cho thẻ lùi cấp. */
  narration?: string;
};

/** Cảnh dài hơn ngần này bị chia đôi (người xem mỏi mắt); ngắn hơn SCENE_MIN_SECONDS thì gộp (cắt giật). */
export const SCENE_MAX_SECONDS = 6;
export const SCENE_MIN_SECONDS = 3;

export const storyboardSchema = z.object({
  scenes: z.array(
    z.object({
      kind: z.enum(["map", "terrain", "card", "art"]),
      from: z.number().int().min(0),
      to: z.number().int().min(0),
      title: z.string().optional(),
      subtitle: z.string().optional(),
      places: z.array(z.string()).optional(),
      route: z.array(z.string()).optional(),
      battles: z.array(z.string()).optional(),
      artQuery: z.string().optional(),
      artPrompt: z.string().optional(),
      camera: z.enum(["hold", "push", "pan"]),
      sfx: z.array(z.enum(["drum", "shout", "horn", "fire", "water"])),
    }),
  ),
});

/** Đánh số sẵn từng câu cho AI — bắt model tự đếm 500+ câu là lệch chắc chắn. */
export function numberSentences(script: string): string {
  return sentences(script)
    .map((sentence, i) => `[${i}] ${sentence}`)
    .join("\n");
}

/** Prompt đạo diễn: kịch bản + hồ sơ → danh sách cảnh phủ kín kịch bản. */
export function storyboardPrompt(script: string, dossierText: string, topic?: string): PromptPair {
  const topicBlock = topic ? topicBlockText(topic) : "";
  const numbered = numberSentences(script);
  const dossier = dossierText;
  const systemText = promptText(StoryPromptKey.HistoryStoryboardSystem);
  const storyboardText = promptText(StoryPromptKey.HistoryStoryboardPrompt, { topic_block: topicBlock, numbered, dossier });

  return { system: systemText, prompt: storyboardText };
}

/** Khối đề tài video đặt đầu prompt đạo diễn. */
function topicBlockText(topic: string): string {
  const topicText = promptText(StoryPromptKey.HistoryStoryboardTopicBlock, { topic });

  return topicText;
}

/** Yêu cầu đạo diễn kèm bài học crew; có `qcNote` thì thêm yêu cầu sửa của kiểm duyệt. */
export async function directorRequest(script: string, dossier: string, topic?: string, qcNote?: string): Promise<PromptPair> {
  const request = storyboardPrompt(script, dossier, topic);
  const lessons = await lessonsFor({ role: "director", channel: "lich-su" });
  const system = withCrewLessons({ text: request.system, lessons });
  const prompt = qcNote ? qcNoteText({ prompt: request.prompt, qcNote }) : request.prompt;

  return { system, prompt };
}

/** Đầu vào ghép yêu cầu sửa của kiểm duyệt vào prompt đạo diễn. */
type QcNoteInput = {
  /** Prompt đạo diễn gốc. */
  prompt: string;
  /** Yêu cầu sửa của kiểm duyệt. */
  qcNote: string;
};

/** Prompt đạo diễn kèm yêu cầu sửa của kiểm duyệt. */
function qcNoteText({ prompt, qcNote }: QcNoteInput): string {
  const noteText = promptText(StoryPromptKey.HistoryStoryboardQcNote, { prompt, qc_note: qcNote });

  return noteText;
}

/** Đạo diễn AI (job film-director) chia kịch bản lịch sử thành các cảnh có loại, camera và sfx. */
export async function generateStoryboard(ai: RoutedTextProvider, request: PromptPair): Promise<DirectedScene[]> {
  const { scenes } = await ai.generateJson({
    ...request,
    schema: storyboardSchema,
    temperature: 0.4,
    job: "film-director",
    maxOutputTokens: 32_000,
  });
  return scenes.sort((a, b) => a.from - b.from);
}

/** Dựng yêu cầu đạo diễn từ kịch bản, hồ sơ tư liệu và đề tài rồi gọi `generateStoryboard`. */
export async function directScript(ai: RoutedTextProvider, script: string, dossier: string, topic?: string) {
  return generateStoryboard(ai, await directorRequest(script, dossier, topic));
}

/**
 * Mốc giây của từng CÂU. Mốc giọng (cue) nhỏ hơn câu — text.ts còn chẻ câu dài thành nhiều cue 70 ký tự —
 * nên không được tra `cues[chỉ số câu]`: phải quy theo tỉ lệ ký tự trên toàn bộ lời đọc.
 */
export function sentenceTimes(cues: Cue[], seconds: number): { start: number; end: number }[] {
  const spoken = cues.map((c) => c.text).join(" ");
  const parts = sentences(spoken);
  const total = parts.reduce((n, p) => n + p.length, 0) || 1;
  let walked = 0;
  return parts.map((part) => {
    const start = (walked / total) * seconds;
    walked += part.length;
    return { start, end: (walked / total) * seconds };
  });
}

/**
 * Máy quay cho MỌI phần của một cảnh tranh dài bị chia (AC-2, chủ kênh chê zoom/rung nghiệp dư — 6/12/2026):
 * luôn "hold" đứng yên, kể cả khi đạo diễn chọn "pan" cho cảnh gốc. Review vòng 1: `pan_right` tính `x` theo
 * `on/frames` (`cameraFilter`, scene-grade.ts) — `on` đếm lại từ 0 ở MỖI file mp4 render riêng của từng phần
 * (`sceneArtifactPaths`), nên "giữ pan cho mọi phần" lại lia hết bề ngang ảnh rồi GIẬT VỀ MÉP TRÁI ở đầu mỗi
 * phần kế — đúng thứ rung/giật chủ kênh chê, không phải "lia chậm cùng hướng". Chỉ "hold" mới liền mạch thật
 * giữa các phần (không có chuyển động để giật lại).
 */
function stillCameraFor(): Shot["camera"] {
  return "hold";
}

/** Chia một shot quá dài thành các phần ≤ SCENE_MAX_SECONDS, cắt đều; cảnh tranh ("art") bị chia thì MỌI phần
 * dùng CÙNG một máy quay đứng yên/lia chậm (xem `stillCameraFor`) — cảnh khác (map/terrain/card) giữ máy quay gốc. */
function splitLong(shot: Shot): Shot[] {
  const length = shot.end - shot.start;
  if (length <= SCENE_MAX_SECONDS) return [shot];
  const parts = Math.ceil(length / SCENE_MAX_SECONDS);
  const each = length / parts;
  const camera = shot.kind === "art" ? stillCameraFor() : shot.camera;
  return Array.from({ length: parts }, (_, i) => ({ ...shot, start: shot.start + each * i, end: shot.start + each * (i + 1), camera }));
}

/** Gộp shot ngắn hơn SCENE_MIN_SECONDS vào shot trước (hoặc shot sau nếu nó là shot đầu). */
function mergeShort(shots: Shot[]): Shot[] {
  const merged: Shot[] = [];
  for (const shot of shots) {
    const previous = merged.at(-1);
    if (previous && shot.end - shot.start < SCENE_MIN_SECONDS) previous.end = shot.end;
    else merged.push({ ...shot });
  }
  // Shot đầu quá ngắn: gộp xuống shot sau.
  if (merged.length > 1 && merged[0].end - merged[0].start < SCENE_MIN_SECONDS) {
    merged[1].start = merged[0].start;
    merged.shift();
  }
  return merged;
}

/**
 * Cảnh của AI → shot có mốc giây: quy chỉ số câu ra giây, chia cảnh dài, gộp cảnh ngắn, nối liền mạch.
 * AI phủ thiếu phần cuối thì CHÈN THÊM cảnh (nhân bản cảnh cuối) — không giãn một cảnh ra hàng chục phút.
 */
export function scenesToShots(scenes: DirectedScene[], cues: Cue[], seconds: number): Shot[] {
  const times = sentenceTimes(cues, seconds);
  const spanOf = (from: number, to: number) => {
    const first = times[Math.min(Math.max(0, from), times.length - 1)];
    const last = times[Math.min(Math.max(0, to), times.length - 1)];
    return { start: first?.start ?? 0, end: Math.max(last?.end ?? seconds, (first?.start ?? 0) + 0.1) };
  };
  const lines = sentences(cues.map((c) => c.text).join(" "));
  const narrationOf = (from: number, to: number) => lines.slice(Math.max(0, from), Math.max(0, to) + 1).join(" ");
  const raw = scenes.flatMap((scene) => splitLong({ ...scene, ...spanOf(scene.from, scene.to), narration: narrationOf(scene.from, scene.to) }));
  const shots = mergeShort(raw);
  if (!shots.length) return [];
  shots[0].start = 0;
  for (let i = 1; i < shots.length; i++) shots[i].start = shots[i - 1].end;
  return chainToEnd(shots, seconds);
}

/** Nối các shot liền mạch tới hết giọng đọc; thiếu thì thêm cảnh mới giống cảnh cuối, thừa thì cắt bớt. */
function chainToEnd(shots: Shot[], seconds: number): Shot[] {
  const filled = shots.filter((shot) => shot.start < seconds);
  const last = filled.at(-1)!;
  if (last.end > seconds) last.end = seconds;
  while (last.end < seconds || filled.at(-1)!.end < seconds) {
    const tail = filled.at(-1)!;
    if (tail.end >= seconds) break;
    const end = Math.min(seconds, tail.end + SCENE_MAX_SECONDS);
    filled.push({ ...tail, start: tail.end, end });
  }
  const tail = filled.at(-1)!;
  // Phần đuôi ngắn hơn cảnh tối thiểu: nhập vào cảnh trước thay vì để một cảnh chớp nhoáng.
  if (filled.length > 1 && tail.end - tail.start < SCENE_MIN_SECONDS) {
    filled[filled.length - 2].end = tail.end;
    filled.pop();
  }
  return filled;
}
