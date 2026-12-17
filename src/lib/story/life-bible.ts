// Hồ sơ truyện (Story Bible) của chuyện đời — phần THUẦN của Story Architect lượt 2: schema zod, prompt, dựng chữ hồ sơ cho
// Writer/Script Doctor. Lượt 1 (5 phương án + chọn) ở life-plot-options.ts; gọi AI + ghi DB ở life-architect.ts.
// Zod ở đây KHÔNG dùng .transform (z.toJSONSchema trong ai/cli.ts ném lỗi); refine chỉ chạy sau khi parse nên
// mọi ràng buộc refine đều được nhắc lại trong prompt.
import { LIFE_TURNS_TARGET } from "./life";
import { createHash } from "node:crypto";
import { z } from "zod";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { lazyDescribed } from "./life-schema";
import type { Chapter } from "@/db/schema";
import type { Prompt } from "./editor";
import { promptText } from "@/lib/prompts/store";
import { LIFE_STORY_NAME_MAX_CHARS } from "./constants/life-rival.constant";
import { LIFE_ACT_SHARES, LIFE_CLIMAX_MECHANISM_IDS, LIFE_CONFLICT_FIELD_DEFS, LIFE_CONTENT_GROUP_IDS, lifeClimaxMechanisms, lifeConflictFields, lifeContentGroups } from "./life-direction";
import {
  architectContext,
  architectSystem,
  lifeDirectionsPrompt,
  lifeDirectionsSchema,
  lifeDirectionSchema,
  lifeDirectionTropeHits,
  lifeForbiddenTropes,
  pickLifeDirection,
  type LifeArchitectInput,
  type LifeStoryDirection,
  type PickedLifeDirection,
} from "./life-plot-options";

export { lifeDirectionsPrompt, lifeDirectionsSchema, lifeDirectionSchema, lifeDirectionTropeHits, lifeForbiddenTropes, pickLifeDirection };
export type { LifeArchitectInput, LifeStoryDirection, PickedLifeDirection };

/** Trần ký tự của hồ sơ khi đưa vào prompt (~3.000 token) — hồ sơ là dữ kiện, không được làm prompt Writer phình. */
export const LIFE_BIBLE_TEXT_MAX_CHARS = 12000;

/** Số hồi của một truyện. */
const ACT_COUNT = LIFE_ACT_SHARES.length;
const MIN_CHARACTERS = 2;
const MAX_CHARACTERS = 8;
const MIN_TWISTS = 3;
const LIST_HARD_CAP = 20;
const ELLIPSIS = "…";

// Trần độ dài từng trường do AI sinh (output không tin cậy): tên · cụm ngắn · câu · đoạn.
const NAME_MAX_CHARS = 60;
const PHRASE_MAX_CHARS = 200;
const SENTENCE_MAX_CHARS = 300;

const requiredText = (max: number) => z.string().min(1).max(max);
const actNumber = z.number().int().min(1).max(ACT_COUNT);
/** Mã cơ chế cao trào hợp lệ của hồ sơ. */
const mechanismIds = LIFE_CLIMAX_MECHANISM_IDS as unknown as [string, ...string[]];
/** Mã nhóm nội dung hợp lệ của hồ sơ. */
const groupIds = LIFE_CONTENT_GROUP_IDS as unknown as [string, ...string[]];

const characterSchema = z.object({
  name: requiredText(NAME_MAX_CHARS),
  role: requiredText(PHRASE_MAX_CHARS),
  want: requiredText(PHRASE_MAX_CHARS).describe("Điều nhân vật muốn"),
  need: requiredText(PHRASE_MAX_CHARS).describe("Điều nhân vật thật sự cần"),
  fear: requiredText(PHRASE_MAX_CHARS),
  flaw: requiredText(PHRASE_MAX_CHARS).describe("Điểm yếu — bắt buộc, không để trống"),
  past: requiredText(SENTENCE_MAX_CHARS),
  hidden: requiredText(SENTENCE_MAX_CHARS).describe("Điều nhân vật giấu"),
  moralLimit: requiredText(PHRASE_MAX_CHARS).describe("Giới hạn đạo đức"),
  hardChoice: requiredText(SENTENCE_MAX_CHARS).describe("Lựa chọn khó nhân vật phải đưa ra"),
});

const clueSchema = z.object({ clue: requiredText(PHRASE_MAX_CHARS), plantAct: actNumber, revealAct: actNumber });
const twistSchema = z.object({ twist: requiredText(SENTENCE_MAX_CHARS), setupAct: actNumber, revealAct: actNumber });
const secretSchema = z.object({ secret: requiredText(SENTENCE_MAX_CHARS), holder: requiredText(NAME_MAX_CHARS), revealAct: actNumber });
const actPlanSchema = z.object({ act: actNumber, goal: requiredText(SENTENCE_MAX_CHARS), events: z.array(requiredText(SENTENCE_MAX_CHARS)).min(1).max(LIST_HARD_CAP) });

const bibleBodySchema = z.object({
  storyName: z.string().max(LIFE_STORY_NAME_MAX_CHARS).optional().describe("Tên truyện ngắn 3–9 chữ, có chủ đề hoặc bài học, khác tiêu đề video; người dẫn đọc khi mời nghe"),
  characters: z.array(characterSchema).max(LIST_HARD_CAP),
  relationships: z.array(z.object({ a: requiredText(NAME_MAX_CHARS), b: requiredText(NAME_MAX_CHARS), nature: requiredText(PHRASE_MAX_CHARS) })).max(LIST_HARD_CAP),
  timeline: z.array(z.object({ when: requiredText(NAME_MAX_CHARS), event: requiredText(SENTENCE_MAX_CHARS) })).max(LIST_HARD_CAP),
  facts: z.array(requiredText(SENTENCE_MAX_CHARS)).max(LIST_HARD_CAP).describe("Sự thật cố định của truyện"),
  whoKnowsWhat: z.array(z.object({ character: requiredText(NAME_MAX_CHARS), knows: requiredText(SENTENCE_MAX_CHARS) })).max(LIST_HARD_CAP),
  secrets: z.array(secretSchema).max(LIST_HARD_CAP),
  clues: z.array(clueSchema).max(LIST_HARD_CAP),
  twists: z.array(twistSchema).max(LIST_HARD_CAP),
  acts: z.array(actPlanSchema).max(LIST_HARD_CAP),
});
type LifeBibleBody = z.infer<typeof bibleBodySchema>;

/** Các lỗi cấu trúc của hồ sơ (5 hồi, ≥3 bước ngoặt cài trước, manh mối gieo trước khi lộ, 2–8 nhân vật có điểm yếu); rỗng = hợp lệ. */
export function lifeBibleViolations(bible: LifeBibleBody): string[] {
  const violations: string[] = [];
  if (bible.acts.length !== ACT_COUNT) violations.push(`Cần đúng ${ACT_COUNT} hồi, có ${bible.acts.length}.`);
  else if (new Set(bible.acts.map((a) => a.act)).size !== ACT_COUNT) violations.push(`Các hồi phải đánh số 1–${ACT_COUNT}, mỗi số một lần.`);
  const turnCount = bible.acts.reduce((sum, act) => sum + act.events.length, 0);
  if (Math.abs(turnCount - LIFE_TURNS_TARGET) > 3) violations.push(`Cần khoảng ${LIFE_TURNS_TARGET} nhịp đổi tình thế (±3), có ${turnCount}.`);
  if ((bible.acts.find(act => act.act === 1)?.events.length ?? 0) < 2) violations.push("Hồi 1 cần ít nhất 2 nhịp đổi tình thế.");
  if (bible.twists.length < MIN_TWISTS) violations.push(`Cần ít nhất ${MIN_TWISTS} bước ngoặt, có ${bible.twists.length}.`);
  if (bible.twists.some((t) => t.setupAct >= t.revealAct)) violations.push("Mỗi bước ngoặt phải cài (setupAct) ở hồi nhỏ hơn hồi lộ (revealAct).");
  if (bible.clues.some((c) => c.plantAct > c.revealAct)) violations.push("Mỗi manh mối phải gieo (plantAct) không muộn hơn hồi lộ (revealAct).");
  if (bible.characters.length < MIN_CHARACTERS || bible.characters.length > MAX_CHARACTERS) {
    violations.push(`Cần ${MIN_CHARACTERS}–${MAX_CHARACTERS} nhân vật, có ${bible.characters.length}.`);
  }
  return violations;
}

const conflictSchema = z.object({
  agent: lazyDescribed(() => requiredText(SENTENCE_MAX_CHARS), LifePromptKey.SchemaConflictAgent),
  action: requiredText(SENTENCE_MAX_CHARS).describe(LIFE_CONFLICT_FIELD_DEFS[1].label),
  motive: lazyDescribed(() => requiredText(SENTENCE_MAX_CHARS), LifePromptKey.SchemaConflictMotive),
  benefit: lazyDescribed(() => requiredText(SENTENCE_MAX_CHARS), LifePromptKey.SchemaConflictBenefit),
  weakness: lazyDescribed(() => requiredText(SENTENCE_MAX_CHARS), LifePromptKey.SchemaConflictWeakness),
  consequence: lazyDescribed(() => requiredText(SENTENCE_MAX_CHARS), LifePromptKey.SchemaConflictConsequence),
  response: lazyDescribed(() => requiredText(SENTENCE_MAX_CHARS), LifePromptKey.SchemaConflictResponse),
});

const directionFieldsSchema = z.object({
  conflict: conflictSchema,
  climaxMechanism: z.enum(mechanismIds).describe("Cơ chế cao trào"),
  contentGroup: z.enum(groupIds).describe("Nhóm nội dung"),
});

/** Lượt 2 của Architect: hồ sơ truyện theo hướng đã chọn (chưa có `sourceKey` — code gắn khi lưu), đủ người gây xung đột, cơ chế cao trào, nhóm nội dung. */
export const lifeStoryBibleSchema = bibleBodySchema.extend(directionFieldsSchema.shape).superRefine((bible, ctx) => {
  for (const message of lifeBibleViolations(bible)) ctx.addIssue({ code: "custom", message });
});
export type LifeStoryBibleDraft = z.infer<typeof lifeStoryBibleSchema>;

/** Hồ sơ đọc lại từ DB: hồ sơ lưu trước định hướng mới không có `conflict`/`climaxMechanism`/`contentGroup` nên các khoá này tuỳ chọn. */
export const storedLifeBibleSchema = bibleBodySchema.extend(directionFieldsSchema.partial().shape);

/** Nội dung hồ sơ (chưa gắn `sourceKey`): hồ sơ nháp của Architect và hồ sơ đã lưu đều gán được vào đây. */
export type LifeStoryBibleContent = z.infer<typeof storedLifeBibleSchema>;

/** Hồ sơ đã lưu ở `chapters.story_bible`: `sourceKey` gắn với tiêu đề + dàn ý lúc dựng (xem `lifeBibleSourceKey`). */
export type LifeStoryBible = LifeStoryBibleContent & {
  /** Khóa của tiêu đề kế hoạch và dàn ý thực sự được chấm. */
  sourceKey: string;
  /** Tên dàn ý đã chấm và tiêu đề công khai đã kiểm định cho cùng candidate. */
  publicationTitle?: {
    /** Tiêu đề Architect đã dùng để dựng hồ sơ. */
    planTitle: string;
    /** Tiêu đề SEO được kiểm trên thân truyện. */
    auditedTitle: string;
  };
};

/** Khoá nhận biết hồ sơ được dựng từ đúng tiêu đề + dàn ý nào (NFC, bỏ khoảng trắng đầu/cuối). */
export function lifeBibleSourceKey(title: string, outline: string): string {
  return createHash("sha1").update(`${title.normalize("NFC").trim()}\n${outline.normalize("NFC").trim()}`).digest("hex");
}

/** Hồ sơ có tiêu đề SEO phải khớp cả bản công khai đã kiểm định và nguồn đã đưa cho Architect. */
export function currentLifeBible(chapter: Pick<Chapter, "title" | "outline" | "storyBible">): LifeStoryBible | null {
  const bible = chapter.storyBible;
  if (!bible) {
    return null;
  }

  const publication = bible.publicationTitle;
  if (publication && chapter.title !== publication.auditedTitle) {
    return null;
  }

  const planTitle = publication?.planTitle ?? chapter.title;
  const sourceKey = lifeBibleSourceKey(planTitle, chapter.outline);

  return bible.sourceKey === sourceKey ? bible : null;
}

/** Lượt viết này cần qua cổng dựng hồ sơ: lượt đầu luôn qua; lượt sau chỉ khi chương chưa có hồ sơ còn hiệu lực (lượt đầu chạy trên Vercel bị bỏ qua). */
export const lifeBibleNeeded = (mode: "start" | "continue" | "finish", chapter: Pick<Chapter, "title" | "outline" | "storyBible">): boolean =>
  mode === "start" || currentLifeBible(chapter) === null;

/** Đầu vào `lifeArchitectJobOutput`: 5 hướng, hướng code đã chọn và hồ sơ dựng theo hướng đó. */
export type LifeArchitectJobInput = { directions: readonly LifeStoryDirection[]; picked: PickedLifeDirection; bible: LifeStoryBible; outline?: LifeArchitectJobOutput["outline"] };

/** Dữ liệu Studio đọc lại từ `crew_jobs.output` của vai story-architect — schema lỏng vì job cũ thiếu `bible`, `title`, `details`. */
export const lifeArchitectJobOutputSchema = z.object({
  pickedIndex: z.number(),
  directions: z.array(
    z.object({
      index: z.number(),
      logline: z.string(),
      scores: z.record(z.string(), z.number()),
      tropeHits: z.array(z.string()),
      title: z.string().optional(),
      details: z.array(z.string()).optional(),
    }),
  ),
  bible: z.unknown().optional(),
  /** Kết quả vòng Outline Doctor (job cũ không có): hồ sơ trong `bible` có thể đã được sửa khác bản dựng theo hướng đã chọn. */
  outline: z.object({ revised: z.boolean(), score: z.number().nullable(), scoreHistory: z.array(z.number()), ending: z.string() }).optional(),
});
export type LifeArchitectJobOutput = z.infer<typeof lifeArchitectJobOutputSchema>;

const DIRECTION_DETAIL_LABELS: readonly (readonly [keyof LifeStoryDirection, string])[] = [
  ["conflictAgent", "Người gây xung đột"],
  ["motives", "Động cơ"],
  ["protagonistGoal", "Mục tiêu nhân vật chính"],
  ["protagonistAction", "Hành động tạo bước ngoặt"],
  ["climax", "Cao trào"],
  ["consequences", "Hệ quả"],
  ["ending", "Kết và giải toả"],
  ["difference", "Khác truyện đã có"],
];

/** Các mục 3–11 của một phương án thành dòng "nhãn: nội dung" (kèm chuỗi đối đầu) để Studio hiển thị. */
function directionDetails(direction: LifeStoryDirection): string[] {
  const lines = DIRECTION_DETAIL_LABELS.map(([key, label]) => `${label}: ${String(direction[key])}`);
  lines.splice(4, 0, ...direction.confrontations.map((c, i) => `Đối đầu ${i + 1}: ${c}`));
  return lines;
}

/** Gói kết quả Architect để ghi `crew_jobs.output`: chủ kênh xem trên Studio vì sao hướng này thắng và toàn văn hồ sơ. */
export function lifeArchitectJobOutput({ directions, picked, bible, outline }: LifeArchitectJobInput): LifeArchitectJobOutput {
  return {
    pickedIndex: picked.index,
    directions: directions.map((direction, index) => ({
      index,
      title: direction.title,
      logline: direction.logline,
      scores: direction.scores,
      tropeHits: lifeDirectionTropeHits(direction),
      details: directionDetails(direction),
    })),
    bible,
    outline,
  };
}

/** Hướng đã chọn ở lượt 1, đầu vào lượt 2. */
export type LifeBiblePromptInput = LifeArchitectInput & { direction: LifeStoryDirection };

/** Prompt lượt 2: dựng hồ sơ truyện đầy đủ theo hướng đã chọn, nhắc lại mọi ràng buộc mà refine sẽ kiểm. */
export function lifeBiblePrompt(o: LifeBiblePromptInput): Prompt {
  const context = architectContext(o);
  const vars = { ...bibleCountVars(), ...bibleDirectionVars(o.direction), context, conflictLabels: conflictLabelList() };
  const prompt = promptText(LifePromptKey.BiblePrompt, vars);
  const system = architectSystem();

  return { system, prompt };
}

/** Nhãn 7 điều về người gây xung đột, nối bằng dấu phẩy. */
function conflictLabelList(): string {
  const labels = lifeConflictFields().map((f) => f.label);

  return labels.join(", ");
}

/** Các số ràng buộc cấu trúc nhắc lại trong prompt lượt 2. */
function bibleCountVars(): Record<string, string> {
  const counts = {
    actCount: String(ACT_COUNT),
    turns: String(LIFE_TURNS_TARGET),
    minChars: String(MIN_CHARACTERS),
    maxChars: String(MAX_CHARACTERS),
    minTwists: String(MIN_TWISTS),
  };

  return counts;
}

/** Các trường của hướng đã chọn đưa vào prompt lượt 2. */
function bibleDirectionVars(direction: LifeStoryDirection): Record<string, string> {
  const confrontations = direction.confrontations.join(" → ");
  const vars = {
    title: direction.title,
    logline: direction.logline,
    conflictAgent: direction.conflictAgent,
    motives: direction.motives,
    goal: direction.protagonistGoal,
    confrontations,
    protagonistAction: direction.protagonistAction,
    climaxMechanism: direction.climaxMechanism,
    climax: direction.climax,
    consequences: direction.consequences,
    ending: direction.ending,
    contentGroup: direction.contentGroup,
  };

  return vars;
}

const labelOf = (items: readonly { id: string; label: string }[], id: string | undefined) => items.find((item) => item.id === id)?.label;

function conflictSections(bible: LifeStoryBibleContent): string[] {
  if (!bible.conflict) return [];
  const conflict = bible.conflict;
  const lines = lifeConflictFields().map((f) => `- ${f.label}: ${conflict[f.id as keyof typeof conflict]}`);
  const climax = labelOf(lifeClimaxMechanisms(), bible.climaxMechanism);
  const group = labelOf(lifeContentGroups(), bible.contentGroup);
  if (climax) lines.push(`- Cơ chế cao trào: ${climax}`);
  if (group) lines.push(`- Nhóm nội dung: ${group}`);
  return [`Người gây xung đột và cao trào:\n${lines.join("\n")}`];
}

function bibleSections(bible: LifeStoryBibleContent): string[] {
  const characterLine = (c: LifeStoryBibleContent["characters"][number]) =>
    `- ${c.name} (${c.role}): muốn ${c.want}; cần ${c.need}; sợ ${c.fear}; điểm yếu ${c.flaw}; quá khứ ${c.past}; giấu ${c.hidden}; giới hạn đạo đức ${c.moralLimit}; lựa chọn khó ${c.hardChoice}`;
  return [
    ...conflictSections(bible),
    `Dàn ý 5 hồi:\n${bible.acts.map((a) => `- Hồi ${a.act}: ${a.goal} — ${a.events.join("; ")}`).join("\n")}`,
    `Bước ngoặt (cài trước khi lộ):\n${bible.twists.map((t) => `- ${t.twist} (cài hồi ${t.setupAct}, lộ hồi ${t.revealAct})`).join("\n")}`,
    `Manh mối:\n${bible.clues.map((c) => `- ${c.clue} (gieo hồi ${c.plantAct}, lộ hồi ${c.revealAct})`).join("\n")}`,
    `Bí mật:\n${bible.secrets.map((s) => `- ${s.secret} (do ${s.holder} giữ, lộ hồi ${s.revealAct})`).join("\n")}`,
    `Sự thật cố định:\n${bible.facts.map((f) => `- ${f}`).join("\n")}`,
    `Ai biết gì:\n${bible.whoKnowsWhat.map((w) => `- ${w.character}: ${w.knows}`).join("\n")}`,
    `Nhân vật:\n${bible.characters.map(characterLine).join("\n")}`,
    `Quan hệ:\n${bible.relationships.map((r) => `- ${r.a} — ${r.b}: ${r.nature}`).join("\n")}`,
    `Dòng thời gian:\n${bible.timeline.map((t) => `- ${t.when}: ${t.event}`).join("\n")}`,
  ];
}

/**
 * Hồ sơ dạng chữ cho prompt Writer và Script Doctor, cắt ở LIFE_BIBLE_TEXT_MAX_CHARS. Mục quan trọng cho mạch truyện
 * (người gây xung đột, 5 hồi, bước ngoặt, manh mối, bí mật) đứng đầu nên nếu phải cắt thì mất phần cuối (quan hệ, dòng thời gian).
 */
export function lifeBibleText(bible: LifeStoryBibleContent & { sourceKey?: string }, maxChars = LIFE_BIBLE_TEXT_MAX_CHARS): string {
  const text = bibleSections(bible).join("\n\n");
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`;
}
