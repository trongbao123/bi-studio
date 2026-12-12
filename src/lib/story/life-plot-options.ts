// Lượt 1 của Story Architect chuyện đời: 5 phương án cốt truyện cho cùng tiêu đề (đủ 11 mục), tự chấm, chọn phương án tốt nhất.
// Phần THUẦN (schema zod, prompt, chọn) — gọi AI ở life-architect.ts. Zod KHÔNG dùng .transform (z.toJSONSchema trong ai/cli.ts ném lỗi);
// refine chỉ chạy sau khi parse nên mọi ràng buộc refine đều được nhắc lại trong prompt.
import { z } from "zod";
import type { Prompt } from "./editor";
import { lifeEnding } from "./life";
import { bannedPhraseHits, lifeAvoidBlock, type LifeAvoid } from "./life-anti-template";
import { lifeMotifsIn } from "./life-motif";
import {
  LIFE_ACTS,
  LIFE_CLIMAX_MECHANISMS,
  LIFE_CONTENT_GROUPS,
  LIFE_DIRECTION_BRIEF,
  LIFE_FORBIDDEN_TROPES,
  LIFE_RELIC_MAX_DIRECTIONS,
} from "./life-direction";

export { LIFE_FORBIDDEN_TROPES };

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
const mechanismIds = LIFE_CLIMAX_MECHANISMS.map((m) => m.id) as [string, ...string[]];
const groupIds = LIFE_CONTENT_GROUPS.map((g) => g.id) as [string, ...string[]];

/** Một trong 5 phương án cốt truyện, đủ 11 mục theo định hướng, kèm điểm tự chấm 4 trục (1–10) và mô-típ cấm tự khai. */
export const lifeDirectionSchema = z.object({
  title: requiredText(PHRASE_MAX_CHARS).describe("1. Tiêu đề dự kiến"),
  logline: requiredText(PARAGRAPH_MAX_CHARS).describe("2. Tiền đề hấp dẫn, 2–3 câu"),
  conflictAgent: requiredText(SENTENCE_MAX_CHARS).describe("3. Người gây xung đột (ai, quan hệ gì với nhân vật chính) và hành động cụ thể"),
  motives: requiredText(SENTENCE_MAX_CHARS).describe("4. Động cơ của các bên"),
  protagonistGoal: requiredText(SENTENCE_MAX_CHARS).describe("5. Mục tiêu của nhân vật chính"),
  confrontations: z.array(requiredText(SENTENCE_MAX_CHARS)).min(MIN_CONFRONTATIONS).max(MAX_CONFRONTATIONS).describe("6. Chuỗi 4–5 lần đối đầu, mỗi lần đổi ít nhất một yếu tố"),
  protagonistAction: requiredText(SENTENCE_MAX_CHARS).describe("7. Hành động của nhân vật chính tạo bước ngoặt"),
  climax: requiredText(SENTENCE_MAX_CHARS).describe("8. Cao trào"),
  consequences: requiredText(SENTENCE_MAX_CHARS).describe("9. Hệ quả với các nhân vật"),
  ending: requiredText(SENTENCE_MAX_CHARS).describe("10. Kết thúc và sự giải toả (theo KIỂU KẾT được giao)"),
  difference: requiredText(SENTENCE_MAX_CHARS).describe("11. Điểm khác biệt so với các truyện đã sản xuất"),
  climaxMechanism: z.enum(mechanismIds).describe("Cơ chế cao trào của phương án này"),
  contentGroup: z.enum(groupIds).describe("Nhóm nội dung của phương án này"),
  tropes: z.array(z.string().max(NAME_MAX_CHARS)).max(LIST_HARD_CAP).describe("id các mô-típ cấm mà phương án này dính; mảng rỗng nếu không dính"),
  scores: z.object({
    logic: score.describe("Mọi biến cố có lý do, không trùng hợp vô cớ"),
    depth: score.describe("Chiều sâu nhân vật và động cơ"),
    emotion: score.describe("Cảm xúc người nghe nhận được"),
    surprise: score.describe("Bất ngờ nhưng hợp lý"),
  }),
});
export type LifeStoryDirection = z.infer<typeof lifeDirectionSchema>;

const relicTropeIds = new Set<string>(LIFE_FORBIDDEN_TROPES.filter((t) => t.relic).map((t) => t.id));

/** Lượt 1 của Architect: đúng 5 phương án, tối đa 1 phương án tự khai mô-típ di vật, ≥3 cơ chế cao trào khác nhau. */
export const lifeDirectionsSchema = z
  .object({ directions: z.array(lifeDirectionSchema).length(DIRECTION_COUNT) })
  .superRefine(({ directions }, ctx) => {
    const relics = directions.filter((d) => d.tropes.some((id) => relicTropeIds.has(id))).length;
    if (relics > LIFE_RELIC_MAX_DIRECTIONS) ctx.addIssue({ code: "custom", message: `Tối đa ${LIFE_RELIC_MAX_DIRECTIONS} phương án dùng mô-típ di vật/lá thư/nhật ký/sổ tiết kiệm, có ${relics}.` });
    const mechanisms = new Set(directions.map((d) => d.climaxMechanism)).size;
    if (mechanisms < MIN_DISTINCT_MECHANISMS) ctx.addIssue({ code: "custom", message: `5 phương án cần ít nhất ${MIN_DISTINCT_MECHANISMS} cơ chế cao trào khác nhau, có ${mechanisms}.` });
  });

/** Id các mô-típ cấm mà phương án này dính: tự khai trong `tropes` hoặc nội dung chứa từ khoá của mô-típ. */
export function lifeDirectionTropeHits(direction: LifeStoryDirection): string[] {
  const text = [direction.logline, direction.conflictAgent, direction.protagonistAction, direction.climax, direction.ending].join("\n");
  return LIFE_FORBIDDEN_TROPES.filter((trope) => direction.tropes.includes(trope.id) || bannedPhraseHits(text, trope.cues).length > 0).map((trope) => trope.id);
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
export type LifeArchitectInput = { title: string; outline: string; number: number; avoid?: LifeAvoid; referenceLesson?: string };

export const ARCHITECT_SYSTEM =
  "Bạn là Story Architect của kênh truyện audio chuyện đời tiếng Việt: dựng khung cốt truyện chặt chẽ (người gây xung đột, các lần đối đầu leo thang, bước ngoặt do nhân vật chính tạo ra, manh mối cài trước) cho người viết. Bạn không viết lời kể. Truyện hoàn toàn hư cấu, bối cảnh Việt Nam hiện nay.";

const NARRATOR_LINE = /^.*Người kể\s*:.*$/m;

/** Khối ngữ cảnh chung của cả 2 lượt Architect: dàn ý, kiểu kết, người kể, định hướng sáng tác, khung 5 hồi, truyện cần tránh, mô-típ cấm. */
export function architectContext(o: LifeArchitectInput): string {
  const narrator = o.outline.match(NARRATOR_LINE)?.[0].trim();
  const tropes = LIFE_FORBIDDEN_TROPES.map((t) => `- ${t.id}: ${t.label}`).join("\n");
  return [
    `Truyện: "${o.title}"`,
    `Dàn ý chủ kênh đã chốt:\n${o.outline}`,
    `KIỂU KẾT của truyện này: ${lifeEnding(o.number)}`,
    narrator ? `NGƯỜI KỂ (chốt ở dàn ý, giữ nguyên cả truyện): ${narrator}` : "",
    `ĐỊNH HƯỚNG SÁNG TÁC:\n- ${LIFE_DIRECTION_BRIEF}`,
    `Khung 5 hồi (chỉ là khung nhịp và tỷ lệ, nội dung đi theo cốt truyện riêng):\n${LIFE_ACTS.map((act) => `- ${act}`).join("\n")}`,
    lifeAvoidBlock(o.avoid),
    o.referenceLesson && `BẢN HỌC CẤU TRÚC:\n${o.referenceLesson}`,
    `MÔ-TÍP CẤM (người xem đã quá quen, chê rập khuôn):\n${tropes}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Prompt lượt 1: nghĩ 5 phương án khác nhau, mỗi phương án đủ 11 mục, tự chấm 4 trục. */
export function lifeDirectionsPrompt(o: LifeArchitectInput): Prompt {
  const mechanisms = LIFE_CLIMAX_MECHANISMS.map((m) => `${m.id} (${m.label})`).join("; ");
  const groups = LIFE_CONTENT_GROUPS.map((g) => `${g.id} (${g.label})`).join("; ");
  return {
    system: ARCHITECT_SYSTEM,
    prompt: `${architectContext(o)}

Nghĩ ĐÚNG ${DIRECTION_COUNT} phương án cốt truyện THỰC SỰ khác nhau cho tiêu đề trên (bám dàn ý chủ kênh nhưng khác người gây xung đột, các lần đối đầu, hành động tạo bước ngoặt, cơ chế cao trào và cách kết; không chỉ đổi tên/nghề/bối cảnh). Mỗi phương án đủ 11 mục: title, logline (tiền đề), conflictAgent (người gây xung đột + hành động cụ thể), motives (động cơ các bên), protagonistGoal, confrontations (${MIN_CONFRONTATIONS}–${MAX_CONFRONTATIONS} lần đối đầu, mỗi lần đổi ít nhất một yếu tố), protagonistAction (hành động của nhân vật chính tạo bước ngoặt), climax, consequences, ending (kết + giải toả), difference (khác gì các truyện đã sản xuất của kênh). Thêm climaxMechanism: ${mechanisms}; contentGroup: ${groups}.
Ràng buộc (máy kiểm, sai sẽ bị hỏi lại): tối đa ${LIFE_RELIC_MAX_DIRECTIONS}/${DIRECTION_COUNT} phương án dùng bí mật hé lộ qua di vật/lá thư/nhật ký/sổ tiết kiệm; ít nhất ${MIN_DISTINCT_MECHANISMS} cơ chế cao trào khác nhau trong 5 phương án. Ưu tiên loại phương án dựa vào mô-típ cấm nếu có phương án khác chất lượng tương đương hoặc tốt hơn.
Tự chấm mỗi phương án 4 trục, điểm nguyên ${SCORE_MIN}–${SCORE_MAX}: logic (mọi biến cố có lý do, không trùng hợp vô cớ), depth (chiều sâu nhân vật và động cơ), emotion (cảm xúc người nghe nhận được: tức → giải toả), surprise (khó đoán nhưng hợp lý). Chấm thật, không cho điểm tối đa mọi trục; không chọn phương án chỉ vì twist gây sốc — ưu tiên xung đột hấp dẫn, diễn biến khó đoán, tâm lý thuyết phục, nhân quả chặt chẽ.
Mảng tropes của mỗi phương án: ghi id các MÔ-TÍP CẤM mà phương án đó dính (mảng rỗng nếu không dính).`,
  };
}
