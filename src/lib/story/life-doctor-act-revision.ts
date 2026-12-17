import { QuotaExhaustedError } from "@/lib/ai/gemini";
import { reviseScriptSchema, mergeRevisedParagraphs, type Ai } from "./editor";
import {
  LIFE_DOCTOR_MAX_ACT_REVISIONS_PER_ROUND,
  LIFE_DOCTOR_SEGMENT_MAX_OUTPUT_TOKENS,
  LIFE_DOCTOR_SEGMENT_MAX_WORDS,
  LIFE_DOCTOR_SEGMENT_TEMPERATURE,
  LIFE_DOCTOR_SUMMARY_EDGE_WORDS,
} from "./constants/life-doctor-act-revision.constant";
import { LifeDoctorTaskWeight } from "./enums/LifeDoctorTaskWeight.enum";
import { LIFE_ACT_SHARES } from "./life-direction";
import { listLifeRevisionTasks, renderLifeRevisionPrompt, type LifeDoctorRevisionNotes } from "./life-doctor-revision";
import { splitParagraphs } from "./paragraphs";
import { wordCount } from "./prompts";

/** Đổi tỷ lệ 0–1 sang phần trăm. */
const PERCENT = 100;

/** Đoạn số N trong vị trí nhận xét ("đoạn 9", "đoạn số [9]"). */
const PARA_LOCATION = /đoạn(?:\s+số)?\s*\[?(\d+)/iu;

/** Hồi N trong vị trí nhận xét. */
const ACT_LOCATION = /hồi\s*(\d+)/iu;

/** Nhận xét về cái kết của truyện (đi vào hồi cuối). */
const ENDING_LOCATION = /(?:^|[^\p{L}])(?:cái kết|kết truyện|kết thúc|kết bài|ending)(?:[^\p{L}]|$)|^\s*kết\s*$/iu;

/** Một phần của kịch bản gửi sửa: một hồi, hoặc một khúc của hồi dài hơn trần số từ. */
export type LifeActSegment = {
  /** Số hồi, đếm từ 1. */
  act: number;
  /** Phần thứ mấy trong hồi, đếm từ 1. */
  part: number;
  /** Số phần của hồi. */
  parts: number;
  /** Đoạn đầu (0-based, gồm đầu). */
  startPara: number;
  /** Đoạn cuối (0-based, gồm cuối). */
  endPara: number;
  /** Tổng số từ của phần. */
  words: number;
};

/** Đầu vào sửa theo hồi. */
export type ReviseLifeScriptByActInput = {
  /** Kịch bản đã chấm. */
  text: string;
  /** Phản biện Doctor cần sửa theo. */
  notes: LifeDoctorRevisionNotes;
  /** Hồ sơ truyện, có thể vắng. */
  storyBibleText?: string;
  /** Luật kênh. */
  rules: readonly string[];
  /** Gọi trước khi sửa từng phần — nơi gọi dùng để ghi tiến độ. */
  onSegment?: (segment: LifeActSegment) => void | Promise<void>;
};

/** Việc của một phần: danh sách việc đã dựng thành chữ và điểm ưu tiên. */
type SegmentWork = {
  /** Phần cần sửa. */
  segment: LifeActSegment;
  /** Nhận xét đã gom về phần này. */
  notes: LifeDoctorRevisionNotes;
  /** Tổng điểm ưu tiên của các nhận xét. */
  weight: number;
};

/** Số hồi của đoạn có tâm nằm ở `centerPercent`% độ dài truyện, theo LIFE_ACT_SHARES. */
function actOfPosition(centerPercent: number): number {
  let boundary = 0;
  for (const [index, share] of LIFE_ACT_SHARES.entries()) {
    boundary += share;
    if (centerPercent < boundary) {
      return index + 1;
    }
  }

  return LIFE_ACT_SHARES.length;
}

/** Cắt các đoạn liên tiếp của một hồi thành các khúc ≤ trần số từ, cắt ở ranh giới đoạn. */
function chunkAct(act: number, indexes: readonly number[], wordsOf: readonly number[]): LifeActSegment[] {
  const total = indexes.reduce((sum, index) => sum + wordsOf[index], 0);
  const parts = Math.max(1, Math.ceil(total / LIFE_DOCTOR_SEGMENT_MAX_WORDS));
  const target = total / parts;
  const chunks: number[][] = [[]];
  for (const index of indexes) {
    const current = chunks[chunks.length - 1];
    const filled = current.reduce((sum, taken) => sum + wordsOf[taken], 0);
    const wouldOverflow = current.length > 0 && filled + wordsOf[index] > target && chunks.length < parts;
    if (wouldOverflow) {
      chunks.push([index]);
      continue;
    }
    current.push(index);
  }

  return chunks.map((chunk, position) => ({
    act,
    part: position + 1,
    parts: chunks.length,
    startPara: chunk[0],
    endPara: chunk[chunk.length - 1],
    words: chunk.reduce((sum, index) => sum + wordsOf[index], 0),
  }));
}

/** Chia kịch bản thành các phần theo hồi (tỷ lệ số từ LIFE_ACT_SHARES), phần dài quá trần thì cắt nhỏ; bỏ hồi không có đoạn. */
export function splitLifeRevisionSegments(paras: readonly string[]): LifeActSegment[] {
  const wordsOf = paras.map(wordCount);
  const total = wordsOf.reduce((sum, words) => sum + words, 0) || 1;
  const byAct = new Map<number, number[]>();
  let before = 0;
  for (const [index, words] of wordsOf.entries()) {
    const centerPercent = ((before + words / 2) / total) * PERCENT;
    const act = actOfPosition(centerPercent);
    const taken = byAct.get(act) ?? [];
    byAct.set(act, [...taken, index]);
    before += words;
  }

  return [...byAct.entries()].flatMap(([act, indexes]) => chunkAct(act, indexes, wordsOf));
}

/** Chỉ số phần chứa đoạn `para`, -1 khi ngoài biên. */
function segmentOfPara(segments: readonly LifeActSegment[], para: number): number {
  return segments.findIndex((segment) => para >= segment.startPara && para <= segment.endPara);
}

/** Chỉ số phần đầu của hồi `act`, -1 khi hồi không có đoạn. */
function segmentOfAct(segments: readonly LifeActSegment[], act: number): number {
  return segments.findIndex((segment) => segment.act === act);
}

/** Phần mà vị trí/nhận xét trỏ tới: đoạn → hồi → cái kết (phần cuối); -1 khi không xác định được. */
function locateSegment(segments: readonly LifeActSegment[], location: string, context: string): number {
  const paraMatch = PARA_LOCATION.exec(location);
  if (paraMatch) {
    const found = segmentOfPara(segments, Number(paraMatch[1]));
    if (found >= 0) {
      return found;
    }
  }

  const actMatch = ACT_LOCATION.exec(location);
  if (actMatch) {
    const found = segmentOfAct(segments, Number(actMatch[1]));
    if (found >= 0) {
      return found;
    }
  }

  const isEnding = ENDING_LOCATION.test(location) || ENDING_LOCATION.test(context);

  return isEnding ? segments.length - 1 : -1;
}

/** Trọng số theo mức độ nhận xét; mức minor không tạo việc. */
function findingWeight(severity: string | undefined): number {
  if (severity === "critical") {
    return LifeDoctorTaskWeight.Critical;
  }
  if (severity === "major") {
    return LifeDoctorTaskWeight.Major;
  }

  return 0;
}

/** Gom nhận xét theo phần; việc không có vị trí chuyển cho phần của hồi yếu nhất, nếu Doctor không chỉ ra thì bỏ. */
function routeNotes(notes: LifeDoctorRevisionNotes, segments: readonly LifeActSegment[]): SegmentWork[] {
  const works = segments.map((segment): SegmentWork => ({ segment, notes: { findings: [], issues: [], bibleConflicts: [] }, weight: 0 }));
  const fallbackIndex = notes.weakestAct ? segmentOfAct(segments, notes.weakestAct.act) : -1;
  const add = (index: number, patch: LifeDoctorRevisionNotes, weight: number): void => {
    const target = works[index === -1 ? fallbackIndex : index];
    if (!target) {
      return;
    }

    target.notes = {
      findings: [...(target.notes.findings ?? []), ...(patch.findings ?? [])],
      issues: [...(target.notes.issues ?? []), ...(patch.issues ?? [])],
      bibleConflicts: [...(target.notes.bibleConflicts ?? []), ...(patch.bibleConflicts ?? [])],
    };
    target.weight += weight;
  };

  for (const finding of notes.findings ?? []) {
    const weight = findingWeight(finding.severity);
    if (weight === 0) {
      continue;
    }

    const index = locateSegment(segments, finding.location ?? "", `${finding.problem ?? ""} ${finding.fix ?? ""}`);
    add(index, { findings: [finding] }, weight);
  }
  for (const issue of notes.issues ?? []) {
    add(segmentOfPara(segments, issue.para), { issues: [issue] }, LifeDoctorTaskWeight.Note);
  }
  for (const conflict of notes.bibleConflicts ?? []) {
    add(-1, { bibleConflicts: [conflict] }, LifeDoctorTaskWeight.Note);
  }

  return works.filter((work) => work.weight > 0);
}

/** Chọn tối đa LIFE_DOCTOR_MAX_ACT_REVISIONS_PER_ROUND phần nặng nhất, rồi xếp lại theo thứ tự truyện. */
function pickHeaviest(works: readonly SegmentWork[]): SegmentWork[] {
  const ranked = [...works].sort((a, b) => b.weight - a.weight || a.segment.startPara - b.segment.startPara);
  const picked = ranked.slice(0, LIFE_DOCTOR_MAX_ACT_REVISIONS_PER_ROUND);

  return picked.sort((a, b) => a.segment.startPara - b.segment.startPara);
}

/** Tên hồi (kèm số phần khi hồi bị cắt) để ghi vào prompt. */
function segmentLabel(segment: LifeActSegment): string {
  const partNote = segment.parts > 1 ? ` (phần ${segment.part}/${segment.parts})` : "";

  return `Hồi ${segment.act}${partNote}`;
}

/** Tóm tắt một phần khác: vài từ đầu và vài từ cuối để giữ mạch truyện. */
function summarizeSegment(segment: LifeActSegment, paras: readonly string[]): string {
  const first = paras[segment.startPara].trim().split(/\s+/).slice(0, LIFE_DOCTOR_SUMMARY_EDGE_WORDS).join(" ");
  const last = paras[segment.endPara].trim().split(/\s+/).slice(-LIFE_DOCTOR_SUMMARY_EDGE_WORDS).join(" ");

  const label = segmentLabel(segment);
  const summary = `${label} (đoạn ${segment.startPara}–${segment.endPara}, không sửa): «${first} … ${last}»`;

  return summary;
}

/** Khối nguyên văn của phần đang sửa: từng đoạn đánh số theo vị trí trong cả truyện. */
function renderFullSegment(segment: LifeActSegment, paras: readonly string[]): string {
  const lines = paras.slice(segment.startPara, segment.endPara + 1).map((para, offset) => `[${segment.startPara + offset}] ${para}`);
  const label = segmentLabel(segment);
  const block = `${label}:\n${lines.join("\n\n")}`;

  return block;
}

/** Kịch bản gửi sửa: phần đang sửa đánh số đoạn nguyên văn, các phần khác chỉ còn tóm tắt, theo đúng thứ tự truyện. */
function renderScope(segments: readonly LifeActSegment[], current: LifeActSegment, paras: readonly string[]): string {
  const header = `[Chỉ sửa và chỉ trả lại các đoạn ${current.startPara}–${current.endPara} (${segmentLabel(current)}); phần tóm tắt các hồi khác chỉ để giữ mạch, KHÔNG sửa, KHÔNG trả lại]`;
  const renderBlock = (segment: LifeActSegment): string => (segment === current ? renderFullSegment(segment, paras) : summarizeSegment(segment, paras));
  const blocks = segments.map(renderBlock);

  return [header, ...blocks].join("\n\n");
}

/** Tập số đoạn được phép thay của một phần. */
function editableParasOf(segment: LifeActSegment): Set<number> {
  const editable = new Set<number>();
  for (let para = segment.startPara; para <= segment.endPara; para++) {
    editable.add(para);
  }

  return editable;
}

/** Bản kịch bản đang ghép và cách chia phần của nó. */
type ScriptState = {
  /** Văn bản hiện tại, đã gồm các hồi sửa trước. */
  text: string;
  /** Các phần chia từ bản gốc (số đoạn không đổi khi ghép). */
  segments: readonly LifeActSegment[];
};

/** Sửa một phần bằng một lượt AI nhỏ rồi ghép các đoạn trả về (chỉ trong phần đó) vào `text`. */
async function reviseSegment(ai: Ai, o: ReviseLifeScriptByActInput, work: SegmentWork, current: ScriptState): Promise<string> {
  const tasks = listLifeRevisionTasks(work.notes);
  const script = renderScope(current.segments, work.segment, splitParagraphs(current.text));
  const revision = await ai.generateJson({
    ...renderLifeRevisionPrompt(o, tasks, script),
    schema: reviseScriptSchema,
    temperature: LIFE_DOCTOR_SEGMENT_TEMPERATURE,
    maxOutputTokens: LIFE_DOCTOR_SEGMENT_MAX_OUTPUT_TOKENS,
    job: "script-doctor",
    tier: "quality",
  });
  const revisions = revision?.paragraphs ?? [];
  const editableParas = editableParasOf(work.segment);

  return mergeRevisedParagraphs({ text: current.text, revisions, editableParas });
}

/**
 * Sửa kịch bản theo từng hồi — mỗi lượt chỉ gửi một hồi kèm tóm tắt hồi khác và đúng nhận xét của hồi đó nên đầu ra nhỏ: chia hồi theo tỷ lệ số từ, gom nhận xét Doctor về đúng hồi, chỉ sửa tối đa
 * `LIFE_DOCTOR_MAX_ACT_REVISIONS_PER_ROUND` hồi nặng nhất (tuần tự, hồi sau thấy bản đã ghép của hồi trước).
 *
 * @returns Văn bản gốc nguyên vẹn khi không có việc nào gán được vào hồi, hoặc không đoạn sửa hợp lệ nào được ghép.
 * @throws `QuotaExhaustedError` ngay khi hết quota; lỗi AI khác chỉ ném khi MỌI hồi đã thử đều lỗi và không đổi được chữ nào.
 */
export async function reviseLifeScriptByAct(ai: Ai, o: ReviseLifeScriptByActInput): Promise<string> {
  const segments = splitLifeRevisionSegments(splitParagraphs(o.text));
  const works = pickHeaviest(routeNotes(o.notes, segments));
  let text = o.text;
  let firstError: unknown = null;
  for (const work of works) {
    await o.onSegment?.(work.segment);
    try {
      text = await reviseSegment(ai, o, work, { text, segments });
    } catch (error) {
      if (error instanceof QuotaExhaustedError) {
        throw error;
      }

      firstError ??= error;
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`⚠ Sửa ${segmentLabel(work.segment)} lỗi:`, reason);
    }
  }
  if (text === o.text && firstError) {
    throw firstError;
  }

  return text;
}
