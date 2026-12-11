// Hồ sơ truyện (Story Bible) của chuyện đời — phần THUẦN của Story Architect: schema zod, prompt 2 lượt, chọn hướng cốt truyện
// và dựng chữ hồ sơ cho Writer/Script Doctor. Gọi AI + ghi DB nằm ở life-architect.ts.
// Zod ở đây KHÔNG dùng .transform (z.toJSONSchema trong ai/cli.ts ném lỗi); refine chỉ chạy sau khi parse nên
// mọi ràng buộc refine đều được nhắc lại trong prompt.
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Chapter } from "@/db/schema";
import type { Prompt } from "./editor";
import { LIFE_ACTS, lifeEnding } from "./life";
import { bannedPhraseHits, lifeAvoidBlock, LIFE_OVERUSED_OBJECTS, type LifeAvoid } from "./life-anti-template";

/** Trần ký tự của hồ sơ khi đưa vào prompt (~2.000 token) — hồ sơ là dữ kiện, không được làm prompt Writer phình. */
// 12.000 ký tự (~3k token): chạy thật 11/12/2026 hồ sơ Opus chạm trần 8.000 và mất mục "sự thật cố định"/quan hệ ở cuối.
export const LIFE_BIBLE_TEXT_MAX_CHARS = 12000;

const ACT_COUNT = LIFE_ACTS.length;
const DIRECTION_COUNT = 5;
const SCORE_MIN = 1;
const SCORE_MAX = 10;
const MIN_CHARACTERS = 2;
const MAX_CHARACTERS = 8;
const MIN_TWISTS = 3;
const LIST_HARD_CAP = 20;
const ELLIPSIS = "…";

// Trần độ dài từng trường do AI sinh (output không tin cậy): tên · cụm ngắn · câu · đoạn.
const NAME_MAX_CHARS = 60;
const PHRASE_MAX_CHARS = 200;
const SENTENCE_MAX_CHARS = 300;
const PARAGRAPH_MAX_CHARS = 500;

/** Mô-típ chuyện đời đã quá quen: Architect tự khai hướng nào dính, `pickLifeDirection` loại hướng dính (trừ khi cả 5 đều dính). */
export const LIFE_FORBIDDEN_TROPES = [
  { id: "benh-nan-giau-con", label: "bệnh nan y giấu con cái đến phút chót", cues: ["ung thư giai đoạn cuối", "bệnh nan y", "giấu bệnh"] },
  { id: "thu-long-gia-ngheo", label: "giả nghèo / giả bệnh để thử lòng con cái", cues: ["giả nghèo", "giả bệnh", "thử lòng"] },
  { id: "mat-tri-nho", label: "mất trí nhớ rồi nhớ lại", cues: ["mất trí nhớ"] },
  { id: "tom-bi-trao-con", label: "con bị tráo / bế nhầm từ bệnh viện", cues: ["bị tráo", "bế nhầm"] },
  { id: "dai-gia-an-danh", label: "người nghèo hoá ra là đại gia / chủ tịch ẩn danh", cues: ["đại gia ẩn danh", "chủ tịch ẩn danh", "hoá ra là chủ", "hóa ra là chủ"] },
  { id: "do-vat-hop-cu", label: "hộp thiếc / hộp bánh quy chứa bí mật", cues: LIFE_OVERUSED_OBJECTS },
  { id: "bi-mat-sau-tang", label: "bí mật hé lộ qua di vật / lá thư / sổ tiết kiệm sau khi người thân chết hoặc bệnh", cues: ["di vật", "lá thư để lại", "thư để lại", "sổ tiết kiệm", "sau đám tang", "sau khi mất"] },
  { id: "hy-sinh-am-tham", label: "người thân hy sinh âm thầm, đến cuối con cái mới biết", cues: ["hy sinh âm thầm", "âm thầm hy sinh", "âm thầm giúp đỡ"] },
] as const;

const requiredText = (max: number) => z.string().min(1).max(max);
const actNumber = z.number().int().min(1).max(ACT_COUNT);
const score = z.number().int().min(SCORE_MIN).max(SCORE_MAX);

/** Một trong 5 hướng cốt truyện cho cùng tiêu đề, kèm điểm tự chấm 4 trục (1–10) và mô-típ cấm tự khai. */
export const lifeDirectionSchema = z.object({
  logline: requiredText(PARAGRAPH_MAX_CHARS).describe("Cốt truyện 2–3 câu"),
  centralSecret: requiredText(SENTENCE_MAX_CHARS).describe("Trục xung đột: người gây hại và điều họ làm (hoặc bí mật / sự thật bị giấu nếu truyện thuộc họ bí mật)"),
  turningPoint: requiredText(SENTENCE_MAX_CHARS).describe("Bước ngoặt chính làm cán cân đảo chiều"),
  ending: requiredText(SENTENCE_MAX_CHARS).describe("Cách kết (theo KIỂU KẾT được giao)"),
  tropes: z.array(z.string().max(NAME_MAX_CHARS)).max(LIST_HARD_CAP).describe("id các mô-típ cấm mà hướng này dính; mảng rỗng nếu không dính"),
  scores: z.object({
    logic: score.describe("Mọi biến cố có lý do, không trùng hợp vô cớ"),
    depth: score.describe("Chiều sâu nhân vật và động cơ"),
    emotion: score.describe("Cảm xúc người nghe nhận được"),
    surprise: score.describe("Bất ngờ nhưng hợp lý"),
  }),
});
export type LifeStoryDirection = z.infer<typeof lifeDirectionSchema>;

/** Lượt 1 của Architect: đúng 5 hướng. */
export const lifeDirectionsSchema = z.object({ directions: z.array(lifeDirectionSchema).length(DIRECTION_COUNT) });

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
  if (bible.twists.length < MIN_TWISTS) violations.push(`Cần ít nhất ${MIN_TWISTS} bước ngoặt, có ${bible.twists.length}.`);
  if (bible.twists.some((t) => t.setupAct >= t.revealAct)) violations.push("Mỗi bước ngoặt phải cài (setupAct) ở hồi nhỏ hơn hồi lộ (revealAct).");
  if (bible.clues.some((c) => c.plantAct > c.revealAct)) violations.push("Mỗi manh mối phải gieo (plantAct) không muộn hơn hồi lộ (revealAct).");
  if (bible.characters.length < MIN_CHARACTERS || bible.characters.length > MAX_CHARACTERS) {
    violations.push(`Cần ${MIN_CHARACTERS}–${MAX_CHARACTERS} nhân vật, có ${bible.characters.length}.`);
  }
  return violations;
}

/** Lượt 2 của Architect: hồ sơ truyện theo hướng đã chọn (chưa có `sourceKey` — code gắn khi lưu). */
export const lifeStoryBibleSchema = bibleBodySchema.superRefine((bible, ctx) => {
  for (const message of lifeBibleViolations(bible)) ctx.addIssue({ code: "custom", message });
});
export type LifeStoryBibleDraft = z.infer<typeof lifeStoryBibleSchema>;

/** Hồ sơ đã lưu ở `chapters.story_bible`: `sourceKey` gắn với tiêu đề + dàn ý lúc dựng (xem `lifeBibleSourceKey`). */
export type LifeStoryBible = LifeStoryBibleDraft & { sourceKey: string };

/** Khoá nhận biết hồ sơ được dựng từ đúng tiêu đề + dàn ý nào (NFC, bỏ khoảng trắng đầu/cuối). */
export function lifeBibleSourceKey(title: string, outline: string): string {
  return createHash("sha1").update(`${title.normalize("NFC").trim()}\n${outline.normalize("NFC").trim()}`).digest("hex");
}

/**
 * Hồ sơ còn hiệu lực của chương: chỉ trả khi `sourceKey` khớp tiêu đề + dàn ý HIỆN TẠI. Chủ kênh sửa tiêu đề/dàn ý
 * (hoặc liferewrite khôi phục bản cũ) thì hồ sơ cũ không còn đúng truyện → coi như chưa có.
 */
export function currentLifeBible(chapter: Pick<Chapter, "title" | "outline" | "storyBible">): LifeStoryBible | null {
  const bible = chapter.storyBible;
  if (!bible) return null;
  return bible.sourceKey === lifeBibleSourceKey(chapter.title, chapter.outline) ? bible : null;
}

/** Id các mô-típ cấm mà hướng này dính: tự khai trong `tropes` hoặc nội dung chứa từ khoá của mô-típ. */
export function lifeDirectionTropeHits(direction: LifeStoryDirection): string[] {
  const text = [direction.logline, direction.centralSecret, direction.turningPoint, direction.ending].join("\n");
  return LIFE_FORBIDDEN_TROPES.filter((trope) => direction.tropes.includes(trope.id) || bannedPhraseHits(text, trope.cues).length > 0).map((trope) => trope.id);
}

const directionTotal = ({ scores }: LifeStoryDirection) => scores.logic + scores.depth + scores.emotion + scores.surprise;

/** Hướng được chọn: vị trí trong danh sách gốc, chính hướng đó và tổng 4 trục. */
export type PickedLifeDirection = { index: number; direction: LifeStoryDirection; total: number };

/**
 * Chọn hướng cốt truyện tốt nhất TỔNG THỂ (không phải sốc nhất): bỏ hướng dính mô-típ cấm (trừ khi cả danh sách đều dính),
 * rồi lấy tổng 4 trục cao nhất; hoà thì logic cao hơn, rồi chiều sâu cao hơn, rồi số thứ tự nhỏ hơn. Thuần và tất định.
 */
export function pickLifeDirection(directions: readonly LifeStoryDirection[]): PickedLifeDirection {
  if (!directions.length) throw new Error("Không có hướng cốt truyện nào để chọn.");
  const candidates = directions.map((direction, index) => ({ direction, index, total: directionTotal(direction), isClean: lifeDirectionTropeHits(direction).length === 0 }));
  const cleanCandidates = candidates.filter((c) => c.isClean);
  const pool = cleanCandidates.length ? cleanCandidates : candidates;
  const best = pool.reduce((leader, c) => (outranks(c, leader) ? c : leader));
  return { index: best.index, direction: best.direction, total: best.total };
}

/** Đầu vào `lifeArchitectJobOutput`: 5 hướng, hướng code đã chọn và hồ sơ dựng theo hướng đó. */
export type LifeArchitectJobInput = { directions: readonly LifeStoryDirection[]; picked: PickedLifeDirection; bible: LifeStoryBible };

/** Dữ liệu Studio đọc lại từ `crew_jobs.output` của vai story-architect — schema lỏng vì job cũ có thể thiếu `bible`. */
export const lifeArchitectJobOutputSchema = z.object({
  pickedIndex: z.number(),
  directions: z.array(z.object({ index: z.number(), logline: z.string(), scores: z.record(z.string(), z.number()), tropeHits: z.array(z.string()) })),
  bible: z.unknown().optional(),
});
export type LifeArchitectJobOutput = z.infer<typeof lifeArchitectJobOutputSchema>;

/** Gói kết quả Architect để ghi `crew_jobs.output`: chủ kênh xem trên Studio vì sao hướng này thắng và toàn văn hồ sơ. */
export function lifeArchitectJobOutput({ directions, picked, bible }: LifeArchitectJobInput): LifeArchitectJobOutput {
  return {
    pickedIndex: picked.index,
    directions: directions.map((direction, index) => ({ index, logline: direction.logline, scores: direction.scores, tropeHits: lifeDirectionTropeHits(direction) })),
    bible,
  };
}

type RankedDirection = { direction: LifeStoryDirection; total: number };

function outranks(a: RankedDirection, b: RankedDirection): boolean {
  if (a.total !== b.total) return a.total > b.total;
  if (a.direction.scores.logic !== b.direction.scores.logic) return a.direction.scores.logic > b.direction.scores.logic;
  return a.direction.scores.depth > b.direction.scores.depth;
}

/** Đầu vào prompt Architect: tiêu đề + dàn ý chủ kênh đã chốt, số truyện (chọn kiểu kết) và đồ vật/câu mở đã dùng gần đây. */
export type LifeArchitectInput = { title: string; outline: string; number: number; avoid?: LifeAvoid };

/** Hướng đã chọn ở lượt 1, đầu vào lượt 2. */
export type LifeBiblePromptInput = LifeArchitectInput & { direction: LifeStoryDirection };

const ARCHITECT_SYSTEM =
  "Bạn là Story Architect của kênh truyện audio chuyện đời tiếng Việt: dựng khung cốt truyện chặt chẽ (động cơ, bí mật, manh mối, bước ngoặt cài trước) cho người viết. Bạn không viết lời kể. Truyện hoàn toàn hư cấu, bối cảnh Việt Nam hiện nay.";

const NARRATOR_LINE = /^.*Người kể\s*:.*$/m;

function architectContext(o: LifeArchitectInput): string {
  const narrator = o.outline.match(NARRATOR_LINE)?.[0].trim();
  const tropes = LIFE_FORBIDDEN_TROPES.map((t) => `- ${t.id}: ${t.label}`).join("\n");
  return [
    `Truyện: "${o.title}"`,
    `Dàn ý chủ kênh đã chốt:\n${o.outline}`,
    `KIỂU KẾT của truyện này: ${lifeEnding(o.number)}`,
    narrator ? `NGƯỜI KỂ (chốt ở dàn ý, giữ nguyên cả truyện): ${narrator}` : "",
    `Khung 5 hồi (chỉ là khung nhịp, nội dung đi theo cốt truyện riêng):\n${LIFE_ACTS.map((act) => `- ${act}`).join("\n")}`,
    lifeAvoidBlock(o.avoid),
    `MÔ-TÍP CẤM (người xem đã quá quen, chê rập khuôn):\n${tropes}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Prompt lượt 1: nghĩ 5 hướng cốt truyện khác nhau cho cùng tiêu đề và tự chấm 4 trục. */
export function lifeDirectionsPrompt(o: LifeArchitectInput): Prompt {
  return {
    system: ARCHITECT_SYSTEM,
    prompt: `${architectContext(o)}

Nghĩ ĐÚNG 5 hướng cốt truyện KHÁC NHAU cho tiêu đề trên (cùng bám dàn ý chủ kênh nhưng khác người gây xung đột, các lần đối đầu, bước ngoặt và cách kết). Mỗi hướng xoay quanh MỘT người gây xung đột và các lần đối đầu leo thang có sự việc mới; nhân vật chính hành động/quyết định, không chỉ khám phá bí mật. Không quá 1 trong 5 hướng dùng kiểu bí mật hé lộ qua đồ vật/di vật/lá thư sau khi người thân chết hoặc bệnh. Mỗi hướng ghi: logline, trục xung đột (centralSecret), bước ngoặt chính, cách kết.
Tự chấm mỗi hướng 4 trục, điểm nguyên ${SCORE_MIN}–${SCORE_MAX}: logic (mọi biến cố có lý do, không trùng hợp vô cớ), depth (chiều sâu nhân vật và động cơ), emotion (cảm xúc người nghe nhận được), surprise (bất ngờ nhưng hợp lý). Chấm thật, không cho điểm tối đa mọi trục; hướng tốt là hướng chặt chẽ và thấm, không phải hướng sốc nhất.
Mảng tropes của mỗi hướng: ghi id các MÔ-TÍP CẤM mà hướng đó dính (mảng rỗng nếu không dính).`,
  };
}

/** Prompt lượt 2: dựng hồ sơ truyện đầy đủ theo hướng đã chọn, nhắc lại mọi ràng buộc mà refine sẽ kiểm. */
export function lifeBiblePrompt(o: LifeBiblePromptInput): Prompt {
  const { direction } = o;
  return {
    system: ARCHITECT_SYSTEM,
    prompt: `${architectContext(o)}

HƯỚNG ĐÃ CHỌN:
- Cốt truyện: ${direction.logline}
- Trục xung đột / bí mật trung tâm: ${direction.centralSecret}
- Bước ngoặt chính: ${direction.turningPoint}
- Cách kết: ${direction.ending}

Dựng hồ sơ truyện (Story Bible) theo hướng này: nhân vật, quan hệ, dòng thời gian, sự thật cố định, ai biết gì, bí mật, manh mối kèm hồi gieo và hồi lộ, bước ngoặt cài trước, dàn ý 5 hồi. Ràng buộc (máy kiểm, sai sẽ bị hỏi lại):
- đúng ${ACT_COUNT} hồi trong acts (act 1 tới ${ACT_COUNT}), khớp khung 5 hồi ở trên;
- ${MIN_CHARACTERS}–${MAX_CHARACTERS} nhân vật, mỗi người đủ muốn / cần / sợ / điểm yếu (flaw, không để trống) / quá khứ / điều giấu / giới hạn đạo đức / lựa chọn khó;
- ít nhất ${MIN_TWISTS} bước ngoặt (twists), mỗi cái có setupAct nhỏ hơn revealAct (gieo trước khi lộ ít nhất một hồi);
- mỗi manh mối có plantAct nhỏ hơn hoặc bằng revealAct;
- không dính MÔ-TÍP CẤM; xung đột/đồ vật/bí mật khác hẳn danh sách KHÔNG DÙNG LẠI.
Hồ sơ là dữ kiện cho người viết, không viết lời kể.`,
  };
}

function bibleSections(bible: LifeStoryBible): string[] {
  const characterLine = (c: LifeStoryBible["characters"][number]) =>
    `- ${c.name} (${c.role}): muốn ${c.want}; cần ${c.need}; sợ ${c.fear}; điểm yếu ${c.flaw}; quá khứ ${c.past}; giấu ${c.hidden}; giới hạn đạo đức ${c.moralLimit}; lựa chọn khó ${c.hardChoice}`;
  return [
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
 * (5 hồi, bước ngoặt, manh mối, bí mật) đứng đầu nên nếu phải cắt thì mất phần cuối (quan hệ, dòng thời gian).
 */
export function lifeBibleText(bible: LifeStoryBible): string {
  const text = bibleSections(bible).join("\n\n");
  if (text.length <= LIFE_BIBLE_TEXT_MAX_CHARS) return text;
  return `${text.slice(0, LIFE_BIBLE_TEXT_MAX_CHARS - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`;
}
