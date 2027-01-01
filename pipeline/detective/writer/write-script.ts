import { z } from "zod";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { DetectivePromptKey } from "@/lib/prompts/enums/DetectivePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { askUntilValid } from "../ask-until-valid";
import type { Book, DraftRecord } from "./book-shelf";
import { joinSections, partialProblems, SCRIPT_CHARS, scriptProblems, SECTION_COUNT, sectionProblems, type ScriptSection } from "./script-rules";
import { excerpt, numberedSource, type ParagraphRange, type SourceText } from "./source-text";

const PLAN_JOB = "story-architect";
const WRITE_JOB = "script-doctor";
const REVIEW_JOB = "fact-check";
const PLAN_TOKENS = 24_000;
const WRITE_TOKENS = 16_000;
const REVIEW_TOKENS = 8000;
const BATCH_SIZE = 5;
/** Chừa cho dấu xuống dòng giữa các lô và số đoạn hai chữ số khi ghép cả tập. */
const JOIN_ALLOWANCE = 3;
/** Hai đoạn vừa viết, đưa lại để nối giọng. */
const RECENT_SECTIONS = 2;
const MAX_TITLE_CHARS = 100;
/** Dàn ý phải dùng tới phần này của sách, nếu không là bỏ mất lời giải. */
const MIN_COVERED_SHARE = 0.85;
/** Chia sách làm 10 phần, dàn ý phải lấy từ ít nhất 7 phần, không dồn vào một chương. */
const BOOK_PARTS = 10;
const MIN_USED_PARTS = 7;
const SERIOUS = "nang";

const rangeSchema = z.object({ tu: z.number().int(), den: z.number().int() });
const planSchema = z.object({
  tieuDe: z.string().min(1),
  nhanVat: z.array(z.object({ ten: z.string().min(1), ta: z.string().min(1) })).min(1),
  loiGiai: z.string().min(1),
  doan: z.array(z.object({ ten: z.string().min(1), y: z.string().min(1), nguon: z.array(rangeSchema).min(1) })),
});
const sectionsSchema = z.object({ doan: z.array(z.object({ tieuDe: z.string(), loi: z.string() })) });
/** AI phải chép câu sai và điều nguồn nói trước khi xếp mức; hỏi thẳng "có lỗi không" thì nó bỏ lọt. */
const findingSchema = z.object({ so: z.number().int(), cauSai: z.string().min(1), nguonNoi: z.string().min(1), muc: z.enum([SERIOUS, "nhe"]), sua: z.string().min(1) });
const reviewSchema = z.object({ doan: z.array(findingSchema) });

/** Dàn ý của tập, mỗi đoạn trỏ về chỗ trong nguyên bản. */
export type EpisodePlan = z.infer<typeof planSchema>;

type Finding = z.infer<typeof findingSchema>;

/** Bản viết dở, đủ để lượt sau viết tiếp. */
export interface WriterDraft {
  /** Dàn ý đã đạt. */
  plan?: EpisodePlan;
  /** Các đoạn đã viết và soát xong, theo thứ tự. */
  sections: ScriptSection[];
  /** Cả tập đã soát mạch và đạt mọi luật. */
  isPolished?: boolean;
}

/** Bản viết dở kèm sổ theo dõi, đúng thứ nằm trong DB. */
export type StoredDraft = DraftRecord & Partial<WriterDraft>;

/** Sách và AI dùng cho mọi lời gọi của một tập. */
interface WritingDesk {
  /** Bộ định tuyến AI. */
  ai: RoutedTextProvider;
  /** Cuốn đang kể. */
  book: Book;
  /** Cuốn hẹn cho tập sau. */
  nextBook: Book | null;
  /** Nguyên bản. */
  source: SourceText;
}

/** Việc viết một tập. */
export interface WriteRequest extends WritingDesk {
  /** Bản viết dở của lượt trước. */
  draft: WriterDraft;
  /** Cất bản viết dở sau mỗi phần. */
  save: (draft: WriterDraft) => Promise<void>;
}

/** Tập viết xong. */
export interface WrittenEpisode {
  /** Tiêu đề chương. */
  title: string;
  /** Kịch bản theo khuôn máy dựng. */
  content: string;
}

/** Một lô đoạn cần viết. */
interface Batch extends WritingDesk {
  /** Dàn ý cả tập. */
  plan: EpisodePlan;
  /** Các đoạn đứng trước lô. */
  before: readonly ScriptSection[];
  /** Số thứ tự đoạn đầu của lô, từ 1. */
  first: number;
  /** Số đoạn trong lô. */
  size: number;
  /** Bản cũ và lỗi cần sửa khi viết lại. */
  notes?: string;
}

/** Lượt soát mạch cả tập. */
type WholeScript = Pick<Batch, "ai" | "plan"> & Pick<WriterDraft, "sections">;

/**
 * Chấm dàn ý bằng máy: số đoạn, tiêu đề, chỗ trỏ về nguyên bản.
 * @param plan - dàn ý AI trả về
 * @param paragraphCount - số đoạn văn của nguyên bản
 * @returns các lỗi, rỗng là đạt
 */
export function planProblems(plan: EpisodePlan, paragraphCount: number): string[] {
  const { doan, tieuDe } = plan;
  const isOutside = ({ tu, den }: ParagraphRange) => tu < 1 || den > paragraphCount || tu > den;
  const problems = doan.flatMap(({ nguon }, index) => nguon.some(isOutside) ? [`Đoạn ${index + 1} trỏ ra ngoài sách, sách có ${paragraphCount} đoạn văn.`] : []);
  const ends = doan.flatMap(({ nguon }) => nguon.map(({ den }) => den));
  const covered = Math.max(0, ...ends) / paragraphCount;
  const partSize = paragraphCount / BOOK_PARTS;
  const parts = ends.map((end) => Math.ceil(end / partSize));
  const usedParts = new Set(parts);

  if (doan.length < SECTION_COUNT.min || doan.length > SECTION_COUNT.max) {
    problems.push(`Có ${doan.length} đoạn, cần ${SECTION_COUNT.min} tới ${SECTION_COUNT.max} đoạn.`);
  }

  if (covered < MIN_COVERED_SHARE) {
    problems.push("Dàn ý bỏ mất phần cuối sách, nơi có lời giải.");
  }

  if (usedParts.size < MIN_USED_PARTS) {
    problems.push("Các đoạn dồn vào một phần nhỏ của sách, phải trải theo cả truyện.");
  }

  if (tieuDe.length > MAX_TITLE_CHARS) {
    problems.push(`Tiêu đề dài ${tieuDe.length} ký tự, tối đa ${MAX_TITLE_CHARS}.`);
  }

  return problems;
}

const describeBook = ({ title, originalTitle, author, year }: Book) => `${title} (${originalTitle}), ${author}, ${year}`;

function makePlan({ ai, book, source }: WriteRequest): Promise<EpisodePlan> {
  const system = promptText(DetectivePromptKey.System);
  const vars = { book: describeBook(book), source: numberedSource(source) };
  const ask = (feedback: string) => {
    const prompt = promptText(DetectivePromptKey.Plan, { ...vars, feedback });

    return ai.generateJson({ job: PLAN_JOB, sensitivePrompt: true, maxOutputTokens: PLAN_TOKENS, schema: planSchema, system, prompt });
  };
  const findProblems = (plan: EpisodePlan) => planProblems(plan, source.length);

  return askUntilValid({ label: "Dàn ý", ask, check: findProblems });
}

const isSerious = ({ muc }: Finding) => muc === SERIOUS;
const describeFinding = ({ so, cauSai, nguonNoi, sua }: Finding) => `Đoạn ${so}: "${cauSai}". Đúng ra: ${nguonNoi}. Sửa: ${sua}`;

/** Ghi số đoạn thật lên đầu để lỗi AI báo về khớp với số trong tập. */
function numberedScript(sections: readonly ScriptSection[], first: number): string {
  const blocks = sections.map(({ tieuDe, loi }, index) => `Đoạn ${first + index}. ${tieuDe}\n${loi}`);

  return blocks.join("\n\n");
}

function batchSource({ plan, source, first, size }: Batch): string {
  const start = first - 1;
  const ranges = plan.doan.slice(start, start + size).flatMap(({ nguon }) => nguon);

  return excerpt(source, ranges);
}

async function reviewBatch(batch: Batch, sections: readonly ScriptSection[]): Promise<string[]> {
  const system = promptText(DetectivePromptKey.System);
  const vars = { plan: JSON.stringify(batch.plan), source: batchSource(batch), script: numberedScript(sections, batch.first) };
  const prompt = promptText(DetectivePromptKey.ScriptReview, vars);
  const { doan } = await batch.ai.generateJson({ job: REVIEW_JOB, sensitivePrompt: true, maxOutputTokens: REVIEW_TOKENS, schema: reviewSchema, system, prompt });
  const serious = doan.filter(isSerious);

  return serious.map(describeFinding);
}

async function batchProblems(batch: Batch, sections: readonly ScriptSection[]): Promise<string[]> {
  const { first, size, plan, before } = batch;
  if (sections.length !== size) {
    return [`Lô này cần đúng ${size} đoạn, bản trước có ${sections.length}.`];
  }

  const total = plan.doan.length;
  const { length } = joinSections(sections);
  const shortest = size * Math.ceil(SCRIPT_CHARS.min / total);
  const longest = size * (Math.floor(SCRIPT_CHARS.max / total) - JOIN_ALLOWANCE);
  const written = [...before, ...sections];
  const isComplete = written.length === total;
  const problems = sections.flatMap((section, index) => sectionProblems(section, first + index));
  problems.push(...partialProblems(written, isComplete));
  if (length < shortest) {
    problems.push(`Cả ${size} đoạn mới ${length} ký tự, cần ít nhất ${shortest}. Kể kỹ hơn bằng chi tiết có trong nguyên bản.`);
  }

  if (length > longest) {
    problems.push(`Cả ${size} đoạn dài ${length} ký tự, tối đa ${longest}. Bỏ bớt chi tiết phụ.`);
  }

  return problems.length > 0 ? problems : reviewBatch(batch, sections);
}

async function writeBatch(batch: Batch): Promise<ScriptSection[]> {
  const { ai, book, nextBook, plan, before, first, size, notes = "" } = batch;
  const system = promptText(DetectivePromptKey.System);
  const last = first + size - 1;
  const recent = before.slice(-RECENT_SECTIONS);
  const vars = {
    book: describeBook(book),
    next_book: nextBook ? describeBook(nextBook) : "chưa có",
    plan: JSON.stringify(plan),
    source: batchSource(batch),
    context: numberedScript(recent, first - recent.length),
    lines: `Viết đoạn ${first} tới đoạn ${last}; cả tập có ${plan.doan.length} đoạn.`,
  };
  const { doan } = await askUntilValid({
    label: `Viết đoạn ${first}-${last}`,
    ask: (problems) => {
      const feedback = [notes, problems].filter(Boolean).join("\n\n");
      const prompt = promptText(DetectivePromptKey.Write, { ...vars, feedback });

      return ai.generateJson({ job: WRITE_JOB, sensitivePrompt: true, maxOutputTokens: WRITE_TOKENS, schema: sectionsSchema, system, prompt });
    },
    check: (answer) => batchProblems(batch, answer.doan),
  });

  return doan;
}

async function reviewWhole({ ai, plan, sections }: WholeScript): Promise<Finding[]> {
  const system = promptText(DetectivePromptKey.System);
  const script = numberedScript(sections, 1);
  const prompt = promptText(DetectivePromptKey.FinalReview, { plan: JSON.stringify(plan), script });
  const { doan } = await ai.generateJson({ job: REVIEW_JOB, sensitivePrompt: true, maxOutputTokens: REVIEW_TOKENS, schema: reviewSchema, system, prompt });
  const isInside = ({ so }: Finding) => so >= 1 && so <= sections.length;

  return doan.filter((finding) => isSerious(finding) && isInside(finding));
}

/** Vị trí (từ 0) của đoạn đầu lô chứa đoạn bị lỗi. */
function batchStart({ so }: Finding): number {
  const index = so - 1;

  return index - index % BATCH_SIZE;
}

/** Soát mạch cả tập rồi viết lại đúng các lô có lỗi, một lượt. */
async function polish(request: WriteRequest, plan: EpisodePlan, sections: ScriptSection[]): Promise<ScriptSection[]> {
  const findings = await reviewWhole({ ai: request.ai, plan, sections });
  const byBatch = Map.groupBy(findings, batchStart);
  console.log(`Soát cả tập: ${findings.length} lỗi, viết lại ${byBatch.size} lô`);
  let polished = sections;
  for (const [start, problems] of byBatch) {
    const end = Math.min(start + BATCH_SIZE, polished.length);
    const current = numberedScript(polished.slice(start, end), start + 1);
    const listed = problems.map(describeFinding).join("\n- ");
    const notes = `Bản đã viết của các đoạn này:\n${current}\n\nGiữ nguyên phần tốt, chỉ sửa:\n- ${listed}`;
    const before = polished.slice(0, start);
    const size = end - start;
    const rewritten = await writeBatch({ ...request, plan, before, first: start + 1, size, notes });
    polished = polished.toSpliced(start, size, ...rewritten);
  }

  return polished;
}

/**
 * Viết trọn một tập: dàn ý, từng lô đoạn, soát với nguyên bản, soát mạch cả tập. Cất sau mỗi phần.
 * @param request - AI, sách, nguyên bản, bản viết dở và chỗ cất
 * @returns tiêu đề và kịch bản đã đạt mọi luật
 * @throws Error khi AI hỏng hoặc hết lượt sửa; phần đã cất dùng lại được
 */
export async function writeEpisode(request: WriteRequest): Promise<WrittenEpisode> {
  const { draft, save } = request;
  const plan = draft.plan ?? await makePlan(request);
  let sections = [...draft.sections];
  await save({ ...draft, plan, sections });
  while (sections.length < plan.doan.length) {
    const size = Math.min(BATCH_SIZE, plan.doan.length - sections.length);
    const written = await writeBatch({ ...request, plan, before: sections, first: sections.length + 1, size });
    sections = [...sections, ...written];
    await save({ plan, sections });
  }

  const polished = draft.isPolished ? sections : await polish(request, plan, sections);
  const problems = scriptProblems(polished);
  if (problems.length > 0) {
    // Từng lô đã qua luật cả tập nên chỉ tới đây khi viết lại làm lệch; bản trước khi viết lại vẫn còn trong DB.
    throw new Error(`Kịch bản chưa đạt: ${problems.join(" ")}`);
  }

  await save({ plan, sections: polished, isPolished: true });

  return { title: plan.tieuDe, content: joinSections(polished) };
}
