import { z } from "zod";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { DetectivePromptKey } from "@/lib/prompts/enums/DetectivePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import vocabulary from "../../ve2d/kho/tu-vung.json";
import { pool } from "../ffmpeg";
import { askUntilValid } from "./ask-until-valid";
import { castProblems, castSchema, sharedCast, type Cast } from "./cast";
import { sceneProblems, sceneSchema, type Caption, type Scene } from "./scene-rules";
import { spokenText, unreadableWords, type Pronunciations } from "./script-plan";

const PART_LINES = 40;
const CONTEXT_LINES = 12;
const PARALLEL_PARTS = 4;
const ANSWER_TOKENS = 32_000;
const DIRECTOR_JOB = "film-director";
/** Dạng Unicode dựng sẵn, để tên và cách đọc khớp được với kịch bản. */
const COMPOSED_FORM = "NFC";

const namesSchema = z.object({ ten: z.array(z.object({ goc: z.string().min(1), doc: z.string().min(1) })) });
const partSchema = z.object({ canh: z.array(sceneSchema) });

type NameReading = z.infer<typeof namesSchema>["ten"][number];
type DrawnCharacter = z.infer<typeof castSchema>["nhanVat"][number];

/** Các phần đã chia xong: số thứ tự phần → cảnh. */
export type SceneParts = Record<string, Scene[]>;

/** Thứ cần để chia cảnh cả tập. */
export interface DirectRequest {
  /** Bộ định tuyến AI. */
  ai: RoutedTextProvider;
  /** Phụ đề cả tập. */
  captions: readonly Caption[];
  /** Dàn vai của tập. */
  cast: Cast;
  /** Phần đã chia ở lượt trước; phần mới xong được thêm thẳng vào đây để lượt sau dùng lại. */
  parts: SceneParts;
}

function describeEntry([key, { ta }]: [string, { ta: string }]): string {
  const line = `${key} = ${ta}`;

  return line;
}

function describeAll(table: Readonly<Record<string, { ta: string }>>): string {
  const entries = Object.entries(table);
  const lines = entries.map(describeEntry);

  return lines.join("\n");
}

function vocabularyText(): string {
  const props: Record<string, { ma: string; mau?: string }> = vocabulary.doVat;
  const labelled = Object.entries(props).flatMap(([key, { mau }]) => (mau ? [`${key} → ${mau}`] : []));
  const backgrounds = describeAll(vocabulary.nen);
  const propList = Object.keys(props).join(", ");
  const labelledList = labelled.join("; ");
  const emotions = vocabulary.camXuc.join(", ");
  const poses = Object.keys(vocabulary.dang).join(", ");
  const sections = [
    `Nền:\n${backgrounds}`,
    `Đồ vật: ${propList}`,
    `Đồ vật có chữ, kèm mẫu "ghi": ${labelledList}`,
    `Cảm xúc: ${emotions}`,
    `Dáng: ${poses}`,
  ];

  return sections.join("\n");
}

function pronunciationEntry({ goc, doc }: NameReading): [string, string] {
  const original = goc.normalize(COMPOSED_FORM);
  const spoken = doc.normalize(COMPOSED_FORM);

  return [original, spoken];
}

function pronunciationsOf(readings: readonly NameReading[]): Pronunciations {
  const entries = readings.map(pronunciationEntry);

  return Object.fromEntries(entries);
}

function isUnspeakable({ doc }: NameReading): boolean {
  const spoken = spokenText(doc, {});
  const unread = unreadableWords(spoken, {});

  return unread.length > 0;
}

function missingReadingProblem(word: string): string {
  const problem = `chưa có cách đọc cho "${word}"`;

  return problem;
}

function unspeakableProblem({ goc }: NameReading): string {
  const problem = `cách đọc của "${goc}" chưa phải âm tiết tiếng Việt`;

  return problem;
}

function readingProblems(script: string, readings: readonly NameReading[]): string[] {
  const names = pronunciationsOf(readings);
  const missing = unreadableWords(script, names);
  const unspeakable = readings.filter(isUnspeakable);
  const missingProblems = missing.map(missingReadingProblem);
  const unspeakableProblems = unspeakable.map(unspeakableProblem);
  const problems = [...missingProblems, ...unspeakableProblems];

  return problems;
}

/**
 * Nhờ AI phiên âm tên nước ngoài cho máy đọc giọng.
 * @param ai - bộ định tuyến AI
 * @param script - kịch bản đã duyệt
 * @returns cách đọc theo tên; rỗng khi kịch bản không có từ lạ
 * @throws Error khi còn từ máy không đọc được
 */
export async function pronounceNames(ai: RoutedTextProvider, script: string): Promise<Pronunciations> {
  const words = unreadableWords(script, {});
  if (words.length === 0) {
    return {};
  }

  const wordList = words.join(", ");
  const answer = await askUntilValid({
    label: "Phiên âm tên",
    ask: (feedback) => {
      const system = promptText(DetectivePromptKey.System);
      const prompt = promptText(DetectivePromptKey.Names, { words: wordList, script, feedback });

      return ai.generateJson({ job: DIRECTOR_JOB, sensitivePrompt: true, maxOutputTokens: ANSWER_TOKENS, schema: namesSchema, system, prompt });
    },
    check: ({ ten }) => readingProblems(script, ten),
  });

  return pronunciationsOf(answer.ten);
}

function castEntry({ khoa, ta, ve }: DrawnCharacter) {
  const look = { ta, ve };

  return [khoa, look] as const;
}

/**
 * Nhờ AI đặt ngoại hình cho nhân vật của vụ án, ghép với vai chung.
 * @param ai - bộ định tuyến AI
 * @param script - kịch bản đã duyệt
 * @returns dàn vai đầy đủ của tập
 */
export async function designCast(ai: RoutedTextProvider, script: string): Promise<Cast> {
  const shared = sharedCast();
  const answer = await askUntilValid({
    label: "Dàn vai",
    ask: (feedback) => {
      const system = promptText(DetectivePromptKey.System);
      const sharedList = describeAll(shared);
      const prompt = promptText(DetectivePromptKey.Cast, { cast: sharedList, script, feedback });

      return ai.generateJson({ job: DIRECTOR_JOB, sensitivePrompt: true, maxOutputTokens: ANSWER_TOKENS, schema: castSchema, system, prompt });
    },
    check: ({ nhanVat }) => castProblems(nhanVat),
  });
  const entries = answer.nhanVat.map(castEntry);
  const own = Object.fromEntries(entries);

  return { ...shared, ...own };
}

function numberedLine({ start, end, text }: Caption, position: number): string {
  const seconds = (end - start).toFixed(1);
  const line = `${position} [${seconds}s] ${text}`;

  return line;
}

function numberedLines(captions: readonly Caption[], from: number, to: number): string {
  const selected = captions.slice(from, to + 1);
  const lines = selected.map((caption, index) => numberedLine(caption, from + index));

  return lines.join("\n");
}

async function directPart({ ai, captions, cast }: DirectRequest, part: number): Promise<Scene[]> {
  const from = part * PART_LINES;
  const to = Math.min(captions.length, from + PART_LINES) - 1;
  const characterKeys = Object.keys(cast);
  const names = new Set(characterKeys);
  const contextStart = Math.max(0, from - CONTEXT_LINES);
  const context = from === 0 ? "(đây là đầu tập)" : numberedLines(captions, contextStart, from - 1);
  const partNumber = part + 1;
  const label = `Chia cảnh phần ${partNumber}`;
  const answer = await askUntilValid({
    label,
    ask: (feedback) => {
      const system = promptText(DetectivePromptKey.System);
      const vocabularyList = vocabularyText();
      const castList = describeAll(cast);
      const lines = numberedLines(captions, from, to);
      const prompt = promptText(DetectivePromptKey.Scenes, { vocabulary: vocabularyList, cast: castList, context, lines, feedback });

      return ai.generateJson({ job: DIRECTOR_JOB, sensitivePrompt: true, maxOutputTokens: ANSWER_TOKENS, schema: partSchema, system, prompt });
    },
    check: ({ canh }) => sceneProblems({ scenes: canh, captions, range: { from, to }, cast: names }),
  });

  return answer.canh;
}

/**
 * Chia lời cả tập thành cảnh, nhiều phần song song; phần có sẵn thì giữ.
 * @param request - AI, phụ đề, dàn vai và các phần đã xong
 * @returns mọi cảnh theo thứ tự lời
 * @throws Error khi có phần hỏng; các phần xong đã nằm trong `request.parts`
 */
export async function directScenes(request: DirectRequest): Promise<Scene[]> {
  const { captions, parts } = request;
  const total = Math.ceil(captions.length / PART_LINES);
  const numbers = Array.from({ length: total }, (_, part) => part);
  const failures: string[] = [];
  await pool(numbers, PARALLEL_PARTS, async (part) => {
    if (parts[part]) {
      return;
    }

    try {
      parts[part] = await directPart(request, part);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);

      failures.push(reason);
    }
  });
  if (failures.length > 0) {
    throw new Error(`${failures.length}/${total} phần chia cảnh hỏng. ${failures[0]}`);
  }

  return numbers.flatMap((part) => parts[part]);
}
