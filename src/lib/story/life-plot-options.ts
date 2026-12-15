import { lifeElderProfileBlock, lifeElderRule, type LifeElderProfile } from "./life-elder";
// Lượt 1 của Story Architect chuyện đời: 5 phương án cốt truyện cho cùng tiêu đề (đủ 11 mục), tự chấm, chọn phương án tốt nhất.
// Phần THUẦN (schema zod, prompt, chọn) — gọi AI ở life-architect.ts. Zod KHÔNG dùng .transform (z.toJSONSchema trong ai/cli.ts ném lỗi);
// refine chỉ chạy sau khi parse nên mọi ràng buộc refine đều được nhắc lại trong prompt.
import { z } from "zod";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { lazyDescribed } from "./life-schema";
import { promptText } from "@/lib/prompts/store";
import type { Prompt } from "./editor";
import { lifeEnding } from "./life";
import { bannedPhraseHits, lifeAvoidBlock, type LifeAvoid } from "./life-anti-template";
import { lifeMotifsIn } from "./life-motif";
import {
  LIFE_CLIMAX_MECHANISM_IDS,
  LIFE_CONTENT_GROUP_IDS,
  LIFE_RELIC_MAX_DIRECTIONS,
  lifeActs,
  lifeClimaxMechanisms,
  lifeContentGroups,
  lifeDirectionBrief,
  lifeForbiddenTropes,
} from "./life-direction";

export { lifeForbiddenTropes };

const DIRECTION_COUNT = 5;
const MIN_CONFRONTATIONS = 4;
const MAX_CONFRONTATIONS = 5;
const MIN_DISTINCT_MECHANISMS = 3;
const SCORE_MIN = 1;
const SCORE_MAX = 10;
const LIST_HARD_CAP = 20;
const NAME_MAX_CHARS = 60;
const PHRASE_MAX_CHARS = 200;
const SENTENCE_MAX_CHARS = 300;
const PARAGRAPH_MAX_CHARS = 500;

const requiredText = (max: number) => z.string().min(1).max(max);
const score = z.number().int().min(SCORE_MIN).max(SCORE_MAX);
/** Mã cơ chế cao trào hợp lệ của phương án. */
const mechanismIds = LIFE_CLIMAX_MECHANISM_IDS as unknown as [string, ...string[]];
/** Mã nhóm nội dung hợp lệ của phương án. */
const groupIds = LIFE_CONTENT_GROUP_IDS as unknown as [string, ...string[]];

/** Một trong 5 phương án cốt truyện, đủ 11 mục theo định hướng, kèm điểm tự chấm 4 trục (1–10) và mô-típ cấm tự khai. */
export const lifeDirectionSchema = z.object({
  title: requiredText(PHRASE_MAX_CHARS).describe("1. Tiêu đề dự kiến"),
  logline: requiredText(PARAGRAPH_MAX_CHARS).describe("2. Tiền đề hấp dẫn, 2–3 câu"),
  conflictAgent: lazyDescribed(() => requiredText(SENTENCE_MAX_CHARS), LifePromptKey.SchemaDirectionAgent),
  motives: requiredText(SENTENCE_MAX_CHARS).describe("4. Động cơ của các bên"),
  protagonistGoal: requiredText(SENTENCE_MAX_CHARS).describe("5. Mục tiêu của nhân vật chính"),
  confrontations: lazyDescribed(() => z.array(requiredText(SENTENCE_MAX_CHARS)).min(MIN_CONFRONTATIONS).max(MAX_CONFRONTATIONS), LifePromptKey.SchemaDirectionConfrontations),
  protagonistAction: lazyDescribed(() => requiredText(SENTENCE_MAX_CHARS), LifePromptKey.SchemaDirectionAction),
  climax: requiredText(SENTENCE_MAX_CHARS).describe("8. Cao trào"),
  consequences: requiredText(SENTENCE_MAX_CHARS).describe("9. Hệ quả với các nhân vật"),
  ending: requiredText(SENTENCE_MAX_CHARS).describe("10. Kết thúc và sự giải toả (theo KIỂU KẾT được giao)"),
  difference: requiredText(SENTENCE_MAX_CHARS).describe("11. Điểm khác biệt so với các truyện đã sản xuất"),
  climaxMechanism: z.enum(mechanismIds).describe("Cơ chế cao trào của phương án này"),
  contentGroup: z.enum(groupIds).describe("Nhóm nội dung của phương án này"),
  tropes: z.array(z.string().max(NAME_MAX_CHARS)).max(LIST_HARD_CAP).describe("id các mô-típ cấm mà phương án này dính; mảng rỗng nếu không dính"),
  scores: z.object({
    logic: lazyDescribed(() => score, LifePromptKey.SchemaDirectionLogic),
    depth: score.describe("Chiều sâu nhân vật và động cơ"),
    emotion: score.describe("Cảm xúc người nghe nhận được"),
    surprise: score.describe("Bất ngờ nhưng hợp lý"),
  }),
});
export type LifeStoryDirection = z.infer<typeof lifeDirectionSchema>;

/** Id các mô-típ di vật (tính một lần mỗi lần kiểm schema). */
function relicTropeIds(): Set<string> {
  const relicTropes = lifeForbiddenTropes().filter((t) => t.relic);
  const ids = relicTropes.map((t) => t.id);

  return new Set<string>(ids);
}

/** Mã lỗi tuỳ biến của zod khi ràng buộc chéo giữa các phương án bị vi phạm. */
const ISSUE_CODE = "custom" as const;

/** Lượt 1 của Architect: đúng 5 phương án, tối đa 1 phương án tự khai mô-típ di vật, ≥3 cơ chế cao trào khác nhau. */
export const lifeDirectionsSchema = z
  .object({ directions: z.array(lifeDirectionSchema).length(DIRECTION_COUNT) })
  .superRefine(({ directions }, ctx) => {
    const relicIds = relicTropeIds();
    const relics = directions.filter((d) => d.tropes.some((id) => relicIds.has(id))).length;
    if (relics > LIFE_RELIC_MAX_DIRECTIONS) ctx.addIssue({ code: ISSUE_CODE, message: promptText(LifePromptKey.DirectionsRelicIssue, { max: String(LIFE_RELIC_MAX_DIRECTIONS), count: String(relics) }) });
    const mechanisms = new Set(directions.map((d) => d.climaxMechanism)).size;
    if (mechanisms < MIN_DISTINCT_MECHANISMS) ctx.addIssue({ code: ISSUE_CODE, message: promptText(LifePromptKey.DirectionsMechanismIssue, { min: String(MIN_DISTINCT_MECHANISMS), count: String(mechanisms) }) });
  });

/** Id các mô-típ cấm mà phương án này dính: tự khai trong `tropes` hoặc nội dung chứa từ khoá của mô-típ. */
export function lifeDirectionTropeHits(direction: LifeStoryDirection): string[] {
  const text = [direction.logline, direction.conflictAgent, direction.protagonistAction, direction.climax, direction.ending].join("\n");
  const hit = lifeForbiddenTropes().filter((trope) => direction.tropes.includes(trope.id) || bannedPhraseHits(text, trope.cues).length > 0);

  return hit.map((trope) => trope.id);
}

/** Id mô-típ quá tay (xem life-motif.ts) mà nội dung phương án dính. */
const directionMotifHits = (direction: LifeStoryDirection, overusedMotifs: readonly string[]): string[] =>
  lifeMotifsIn([direction.title, direction.logline, direction.conflictAgent, direction.protagonistAction, direction.climax, direction.ending].join("\n")).filter((id) => overusedMotifs.includes(id));

const directionTotal = ({ scores }: LifeStoryDirection) => scores.logic + scores.depth + scores.emotion + scores.surprise;

/** Phương án được chọn: vị trí trong danh sách gốc, chính phương án đó và tổng 4 trục. */
export type PickedLifeDirection = { index: number; direction: LifeStoryDirection; total: number };

type RankedDirection = { direction: LifeStoryDirection; total: number };

function outranks(a: RankedDirection, b: RankedDirection): boolean {
  if (a.total !== b.total) return a.total > b.total;
  if (a.direction.scores.logic !== b.direction.scores.logic) return a.direction.scores.logic > b.direction.scores.logic;
  return a.direction.scores.depth > b.direction.scores.depth;
}

/**
 * Chọn phương án tốt nhất TỔNG THỂ (không phải sốc nhất): bỏ phương án dính mô-típ cấm và mô-típ đã lặp quá tay gần đây
 * (`overusedMotifs`), nới dần khi cả danh sách đều dính; rồi lấy tổng 4 trục cao nhất; hoà thì logic cao hơn, rồi chiều sâu
 * cao hơn, rồi số thứ tự nhỏ hơn. Thuần và tất định.
 */
export function pickLifeDirection(directions: readonly LifeStoryDirection[], overusedMotifs: readonly string[] = []): PickedLifeDirection {
  if (!directions.length) throw new Error("Không có hướng cốt truyện nào để chọn.");
  const candidates = directions.map((direction, index) => ({
    direction,
    index,
    total: directionTotal(direction),
    isTropeFree: lifeDirectionTropeHits(direction).length === 0,
    isFresh: directionMotifHits(direction, overusedMotifs).length === 0,
  }));
  const pool = [candidates.filter((c) => c.isTropeFree && c.isFresh), candidates.filter((c) => c.isTropeFree), candidates].find((tier) => tier.length) ?? candidates;
  const best = pool.reduce((leader, c) => (outranks(c, leader) ? c : leader));
  return { index: best.index, direction: best.direction, total: best.total };
}

/** Đầu vào prompt Architect: tiêu đề + dàn ý chủ kênh đã chốt, số truyện (chọn kiểu kết) và đồ vật/câu mở đã dùng gần đây. */
export interface LifeArchitectInput {
  /** Locked source title. */
  title: string;
  /** Locked source outline. */
  outline: string;
  /** Story number determines existing rotation. */
  number: number;
  /** Recent channel material to avoid repeating. */
  avoid?: LifeAvoid;
  /** Existing reference lesson. */
  referenceLesson?: string;
  /** New stories bind every Architect and Outline Doctor to the stored narrator. */
  elderProfile?: LifeElderProfile;
}

/** System prompt Story Architect (lấy từ kho prompt). */
export function architectSystem(): string {
  return promptText(LifePromptKey.ArchitectSystem);
}

const NARRATOR_LINE = /^.*Người kể\s*:.*$/m;

/** Khối ngữ cảnh chung của cả 2 lượt Architect: dàn ý, kiểu kết, người kể, định hướng sáng tác, khung 5 hồi, truyện cần tránh, mô-típ cấm. */
export function architectContext(o: LifeArchitectInput): string {
  const narrator = o.outline.match(NARRATOR_LINE)?.[0].trim();
  const tropes = lifeForbiddenTropes().map((t) => `- ${t.id}: ${t.label}`).join("\n");
  const acts = lifeActs().map((act) => `- ${act}`).join("\n");
  const sections = [
    o.elderProfile ? lifeElderRule() : "",
    o.elderProfile ? lifeElderProfileBlock(o.elderProfile) : "",
    promptText(LifePromptKey.ArchitectCtxStory, { title: o.title }),
    promptText(LifePromptKey.ArchitectCtxOutline, { outline: o.outline }),
    promptText(LifePromptKey.ArchitectCtxEnding, { ending: lifeEnding(o.number) }),
    narrator ? promptText(LifePromptKey.ArchitectCtxNarrator, { narrator }) : "",
    promptText(LifePromptKey.ArchitectCtxDirection, { brief: lifeDirectionBrief() }),
    promptText(LifePromptKey.ArchitectCtxActs, { acts }),
    lifeAvoidBlock(o.avoid),
    o.referenceLesson && promptText(LifePromptKey.ArchitectCtxReference, { lesson: o.referenceLesson }),
    promptText(LifePromptKey.ArchitectCtxTropes, { tropes }),
  ];

  const context = sections.filter(Boolean).join("\n\n");

  return context;
}

/** Prompt lượt 1: nghĩ 5 phương án khác nhau, mỗi phương án đủ 11 mục, tự chấm 4 trục. */
export function lifeDirectionsPrompt(o: LifeArchitectInput): Prompt {
  const mechanisms = lifeClimaxMechanisms().map((m) => `${m.id} (${m.label})`).join("; ");
  const groups = lifeContentGroups().map((g) => `${g.id} (${g.label})`).join("; ");
  const prompt = promptText(LifePromptKey.DirectionsPrompt, {
    context: architectContext(o),
    directionCount: String(DIRECTION_COUNT),
    minConfrontations: String(MIN_CONFRONTATIONS),
    maxConfrontations: String(MAX_CONFRONTATIONS),
    mechanisms,
    groups,
    relicMax: String(LIFE_RELIC_MAX_DIRECTIONS),
    minMechanisms: String(MIN_DISTINCT_MECHANISMS),
    scoreMin: String(SCORE_MIN),
    scoreMax: String(SCORE_MAX),
  });

  const system = architectSystem();

  return { system, prompt };
}
