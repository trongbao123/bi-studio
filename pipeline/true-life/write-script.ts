import { z } from "zod";
import type { RoutedJsonRequest, RoutedTextProvider } from "@/lib/ai/types";
import { TrueLifePromptKey } from "@/lib/prompts/enums/TrueLifePromptKey.enum";
import { TrueLifePromptVar } from "@/lib/prompts/enums/TrueLifePromptVar.enum";
import { promptText } from "@/lib/prompts/store";
import { askUntilValid } from "../detective/ask-until-valid";
import { excerpt, numberedSource, type SourceText } from "../detective/writer/source-text";
import {
  BATCH_SIZE,
  JOIN_ALLOWANCE,
  MAX_TITLE_CHARS,
  PLAN_JOB,
  PLAN_TOKENS,
  RECENT_SECTIONS,
  REVIEW_JOB,
  REVIEW_TOKENS,
  SCRIPT_CHARS,
  SECTION_COUNT,
  WRITE_JOB,
  WRITE_TOKENS,
} from "./constants/true-life.constant";
import { FindingSeverity } from "./enums/FindingSeverity.enum";
import { joinSections, partialProblems, scriptProblems, sectionProblems } from "./script-rules";
import type { TrueStory } from "./story-shelf";

/** Khoảng đoạn nguồn mà một phần kể lại. */
const rangeSchema = z.object({ tu: z.number().int(), den: z.number().int() });

/** Dàn ý cả tập. */
const planSchema = z.object({
  tieuDe: z.string(),
  nhanVat: z.array(z.object({ ten: z.string(), ta: z.string() })),
  doan: z.array(z.object({ y: z.string(), nguon: z.array(rangeSchema) })),
});

/** Một chỗ người soát thấy sai. */
const findingSchema = z.object({
  so: z.number().int(),
  cauSai: z.string(),
  nguonNoi: z.string(),
  muc: z.enum(FindingSeverity),
  sua: z.string(),
});

/** Kết quả soát. */
const reviewSchema = z.object({ doan: z.array(findingSchema) });

/** Lời đọc của một lô phần. */
const batchSchema = z.object({ doan: z.array(z.object({ loi: z.string() })) });

/** Dàn ý đã nhận. */
export type Plan = z.infer<typeof planSchema>;

/** Một chỗ sai đã nhận. */
type Finding = z.infer<typeof findingSchema>;

/** Phần đã làm được lưu lại để lượt sau viết tiếp. */
export interface Draft {
  /** Dàn ý đã được nhận. */
  plan?: Plan;
  /** Các phần đã viết xong. */
  sections: string[];
  /** Đã qua lượt soát cả tập. */
  isPolished?: boolean;
}

/** Đầu vào để viết một tập. */
export interface EpisodeRequest {
  /** Bộ gọi AI. */
  ai: RoutedTextProvider;
  /** Chuyện đang kể. */
  story: TrueStory;
  /** Các đoạn trích từ bài báo. */
  source: SourceText;
  /** Bản nháp đã lưu. */
  draft: Draft;
  /** Lưu bản nháp sau mỗi bước. */
  save: (draft: Draft) => Promise<void>;
}

/** Một câu hỏi gửi AI. */
interface Question<Reply> {
  /** Loại việc để chọn model. */
  job: RoutedJsonRequest<Reply>["job"];
  /** Trần token trả về. */
  tokens: number;
  /** Khuôn câu trả lời. */
  schema: z.ZodType<Reply>;
  /** Lời nhắc đã điền. */
  prompt: string;
}

/** Gọi AI với lời nhắc vai chung. */
async function ask<Reply>(ai: RoutedTextProvider, question: Question<Reply>): Promise<Reply> {
  const system = promptText(TrueLifePromptKey.System);

  return ai.generateJson({
    job: question.job,
    sensitivePrompt: true,
    maxOutputTokens: question.tokens,
    schema: question.schema,
    system,
    prompt: question.prompt,
  });
}

/** Tên và tóm tắt chuyện đưa vào lời nhắc. */
function storyCard({ title, summary, cautions }: TrueStory): string {
  return `${title}\n${summary}\nLưu ý bắt buộc: ${cautions}`;
}

/** Lỗi của dàn ý so với nguồn. */
function planProblems(plan: Plan, paragraphCount: number): string[] {
  const count = plan.doan.length;
  const isCountBad = count < SECTION_COUNT.min || count > SECTION_COUNT.max;
  const isStray = (part: Plan["doan"][number]) => {
    const isInside = part.nguon.every(({ tu, den }) => tu >= 1 && tu <= den && den <= paragraphCount);

    return part.nguon.length === 0 || !isInside;
  };
  const strays = plan.doan.filter(isStray);
  const isTitleBad = plan.tieuDe.trim().length === 0 || plan.tieuDe.length > MAX_TITLE_CHARS;
  const problems: string[] = [];
  if (isCountBad) {
    problems.push(`Dàn ý có ${count} phần, cần ${SECTION_COUNT.min}-${SECTION_COUNT.max}.`);
  }
  if (strays.length > 0) {
    problems.push(`Có ${strays.length} phần trỏ ra ngoài ${paragraphCount} đoạn nguồn.`);
  }
  if (isTitleBad) {
    problems.push(`Tiêu đề phải có chữ và không quá ${MAX_TITLE_CHARS} ký tự.`);
  }

  return problems;
}

/** Lập dàn ý cho tới khi mọi phần trỏ đúng vào nguồn. */
async function makePlan({ ai, story, source }: EpisodeRequest): Promise<Plan> {
  const numbered = numberedSource(source);
  const card = storyCard(story);

  const plan = await askUntilValid<Plan>({
    label: "Dàn ý",
    ask: (feedback) => {
      const prompt = promptText(TrueLifePromptKey.Plan, {
        [TrueLifePromptVar.Story]: card,
        [TrueLifePromptVar.Source]: numbered,
        [TrueLifePromptVar.Feedback]: feedback,
      });

      return ask(ai, { job: PLAN_JOB, tokens: PLAN_TOKENS, schema: planSchema, prompt });
    },
    check: (plan) => planProblems(plan, source.length),
  });

  return plan;
}

/** Các phần kèm số thứ tự để người soát chỉ đúng chỗ. */
function numberedScript(sections: readonly string[], first: number): string {
  const blocks = sections.map((text, index) => `Đoạn ${first + index}.\n${text}`);

  return blocks.join("\n\n");
}

/** Lời mô tả một chỗ sai cho người viết. */
function describeFinding({ so, cauSai, nguonNoi, sua }: Finding): string {
  return `Đoạn ${so}: "${cauSai}". Đúng ra: ${nguonNoi}. Sửa: ${sua}`;
}

/** Vị trí và nội dung của một lô. */
interface Batch {
  /** Số thứ tự phần đầu lô, đếm từ 1. */
  first: number;
  /** Số phần trong lô. */
  size: number;
  /** Dàn ý. */
  plan: Plan;
  /** Nguồn mà lô này kể lại. */
  batchSource: string;
}

/** Cắt lô bắt đầu tại vị trí cho trước cùng phần nguồn của nó. */
function batchAt({ source }: EpisodeRequest, plan: Plan, start: number): Batch {
  const parts = plan.doan.slice(start, start + BATCH_SIZE);
  const ranges = parts.flatMap((part) => part.nguon);
  const batchSource = excerpt(source, ranges);

  return { first: start + 1, size: parts.length, plan, batchSource };
}

/** Những chỗ nặng mà người soát thấy trong một lô. */
async function reviewBatch({ ai, story }: EpisodeRequest, batch: Batch, written: readonly string[]): Promise<string[]> {
  const prompt = promptText(TrueLifePromptKey.ScriptReview, {
    [TrueLifePromptVar.Story]: storyCard(story),
    [TrueLifePromptVar.Plan]: JSON.stringify(batch.plan),
    [TrueLifePromptVar.Source]: batch.batchSource,
    [TrueLifePromptVar.Script]: numberedScript(written, batch.first),
  });
  const review = await ask(ai, { job: REVIEW_JOB, tokens: REVIEW_TOKENS, schema: reviewSchema, prompt });
  const serious = review.doan.filter((finding) => finding.muc === FindingSeverity.Serious);

  return serious.map(describeFinding);
}

/** Lỗi của một lô vừa viết: luật máy trước, đối chiếu nguồn sau. */
async function batchProblems(request: EpisodeRequest, batch: Batch, draft: Draft, written: string[]): Promise<string[]> {
  if (written.length !== batch.size) {
    return [`Lô này cần đúng ${batch.size} đoạn, bản trước có ${written.length}.`];
  }

  const total = batch.plan.doan.length;
  const shortest = batch.size * Math.ceil(SCRIPT_CHARS.min / total);
  const longest = batch.size * (Math.floor(SCRIPT_CHARS.max / total) - JOIN_ALLOWANCE);
  const { length } = written.join("");
  const earlier = draft.sections.slice(0, batch.first - 1);
  const writtenEnd = batch.first - 1 + written.length;
  const later = draft.sections.slice(writtenEnd);
  const everything = [...earlier, ...written, ...later];
  const isComplete = everything.length >= total;
  const perSection = written.flatMap((text, index) => sectionProblems(text, batch.first + index));
  const problems = [...perSection, ...partialProblems(everything, isComplete)];
  const isLengthBad = length < shortest || length > longest;
  if (isLengthBad) {
    problems.push(`Lô này dài ${length} ký tự, cần ${shortest}-${longest}.`);
  }

  return problems.length > 0 ? problems : reviewBatch(request, batch, written);
}

/** Lời nhắc viết một lô; lời dặn gồm phần dặn thêm và lỗi của lần trước. */
function batchPrompt({ story }: EpisodeRequest, batch: Batch, draft: Draft, feedback: string): string {
  const last = batch.first + batch.size - 1;
  const recent = draft.sections.slice(0, batch.first - 1).slice(-RECENT_SECTIONS);

  const lines = `Viết phần ${batch.first} đến ${last}; cả tập có ${batch.plan.doan.length} phần.`;

  return promptText(TrueLifePromptKey.Write, {
    [TrueLifePromptVar.Story]: storyCard(story),
    [TrueLifePromptVar.Plan]: JSON.stringify(batch.plan),
    [TrueLifePromptVar.Source]: batch.batchSource,
    [TrueLifePromptVar.Context]: numberedScript(recent, batch.first - recent.length),
    [TrueLifePromptVar.Lines]: lines,
    [TrueLifePromptVar.Feedback]: feedback,
  });
}

/** Viết một lô cho tới khi đạt; lời dặn thêm dùng khi sửa bản đã có. */
async function writeBatch(request: EpisodeRequest, batch: Batch, draft: Draft, notes = ""): Promise<string[]> {
  const findBatchProblems = (reply: z.infer<typeof batchSchema>) => {
    const written = reply.doan.map((part) => part.loi.trim());

    return batchProblems(request, batch, draft, written);
  };
  const label = `Viết đoạn ${batch.first}-${batch.first + batch.size - 1}`;
  const answer = await askUntilValid<z.infer<typeof batchSchema>>({
    label,
    ask: (problems) => {
      const feedback = [notes, problems].filter(Boolean).join("\n\n");
      const prompt = batchPrompt(request, batch, draft, feedback);

      return ask(request.ai, { job: WRITE_JOB, tokens: WRITE_TOKENS, schema: batchSchema, prompt });
    },
    check: findBatchProblems,
  });

  return answer.doan.map((part) => part.loi.trim());
}

/** Chỗ nặng về mạch lạc khi đọc cả tập. */
async function reviewWhole({ ai, story }: EpisodeRequest, plan: Plan, sections: readonly string[]): Promise<Finding[]> {
  const prompt = promptText(TrueLifePromptKey.FinalReview, {
    [TrueLifePromptVar.Story]: storyCard(story),
    [TrueLifePromptVar.Plan]: JSON.stringify(plan),
    [TrueLifePromptVar.Script]: numberedScript(sections, 1),
  });
  const review = await ask(ai, { job: REVIEW_JOB, tokens: REVIEW_TOKENS, schema: reviewSchema, prompt });

  const isSeriousKnown = ({ muc, so }: Finding): boolean => {
    const isSerious = muc === FindingSeverity.Serious;
    const isKnown = so >= 1 && so <= sections.length;

    return isSerious && isKnown;
  };

  return review.doan.filter(isSeriousKnown);
}

/** Vị trí đầu lô chứa phần mang số đã cho. */
function batchStart({ so }: Finding): number {
  const index = so - 1;

  return index - (index % BATCH_SIZE);
}

/** Viết lại các lô bị người soát cả tập chỉ ra. */
async function polish(request: EpisodeRequest, plan: Plan, sections: string[]): Promise<string[]> {
  const findings = await reviewWhole(request, plan, sections);
  const groups = Map.groupBy(findings, batchStart);
  console.log(`Soát cả tập: ${findings.length} chỗ nặng ở ${groups.size} lô.`);
  let polished = sections;
  for (const [start, group] of groups) {
    const batch = batchAt(request, plan, start);
    const current = polished.slice(start, start + batch.size).join("\n\n");
    const fixes = group.map((finding) => `- ${describeFinding(finding)}`).join("\n");
    const notes = `Bản đã viết của các đoạn này:\n${current}\n\nGiữ nguyên phần tốt, chỉ sửa:\n${fixes}`;
    const draft = { plan, sections: polished };
    const rewritten = await writeBatch(request, batch, draft, notes);
    polished = polished.toSpliced(start, batch.size, ...rewritten);
  }

  return polished;
}

/** Viết tiếp các lô còn thiếu, lưu sau mỗi lô. */
async function writeMissing(request: EpisodeRequest, plan: Plan): Promise<string[]> {
  const sections = [...request.draft.sections];
  await request.save({ ...request.draft, plan, sections });
  while (sections.length < plan.doan.length) {
    const batch = batchAt(request, plan, sections.length);
    const written = await writeBatch(request, batch, { plan, sections });
    sections.push(...written);
    await request.save({ plan, sections: [...sections] });
  }

  return sections;
}

/** Viết trọn một tập: dàn ý, từng lô, soát cả tập. */
export async function writeEpisode(request: EpisodeRequest): Promise<{ title: string; content: string }> {
  const plan = request.draft.plan ?? (await makePlan(request));
  const sections = await writeMissing(request, plan);
  const polished = request.draft.isPolished ? sections : await polish(request, plan, sections);
  const problems = scriptProblems(polished);
  if (problems.length > 0) {
    throw new Error(`Kịch bản chưa đạt: ${problems.join(" ")}`);
  }

  await request.save({ plan, sections: polished, isPolished: true });
  const content = joinSections(polished);

  return { title: plan.tieuDe, content };
}
