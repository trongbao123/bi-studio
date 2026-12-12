// Outline Doctor chuyện đời: chấm HỒ SƠ truyện (kế hoạch) của Story Architect theo cùng thang 100 / 7 trục với Script Doctor, và dựng lượt
// Architect sửa hồ sơ theo nhận xét. Phần gọi AI một lượt; vòng lặp nhiều lượt + ghi job ở life-outline-rounds.ts.
import type { Route } from "@/lib/ai/routing";
import type { Ai, Prompt } from "./editor";
import { doctorReasons, lifeDoctorRubricText, lifeDoctorSchema, lifeDoctorScore, type LifeDoctorCritique } from "./life-doctor";
import { lifeBibleText, lifeStoryBibleSchema, type LifeStoryBibleContent, type LifeStoryBibleDraft } from "./life-bible";
import { LIFE_ACTS, LIFE_DISQUALIFIERS, LIFE_FORBIDDEN_TROPES } from "./life-direction";
import { listLifeRevisionTasks, type LifeDoctorRevisionNotes } from "./life-doctor-revision";
import { ARCHITECT_SYSTEM } from "./life-plot-options";
import { LIFE_TURNS_TARGET } from "./life";
import { getLifeReference } from "./life-reference";

const OUTLINE_DOCTOR_TEMPERATURE = 0.2;
const OUTLINE_DOCTOR_MAX_OUTPUT_TOKENS = 5000;
const REVISION_TEMPERATURE = 0.6;
const REVISION_MAX_OUTPUT_TOKENS = 12000;

/** Schema Outline Doctor: chỉ phần chấm điểm của Script Doctor (bảng điểm, lý do từng trục, nhận xét, lỗi loại ngay, số nhịp) — không có góp ý theo đoạn vì kế hoạch không có đoạn văn. */
export const lifeOutlineDoctorSchema = lifeDoctorSchema.pick({ turnCount: true, axisReasons: true, breakdown: true, findings: true, disqualifiers: true });

/** Kết quả chấm dàn ý: `score` do code cộng từ bảng điểm đã kẹp trần (trần dưới ngưỡng nếu dính lỗi loại ngay), `reasons` dựng từ lỗi loại ngay + nhận xét. */
export type LifeOutlineVerdict = Pick<LifeDoctorCritique, "score" | "turnCount" | "axisReasons" | "breakdown" | "findings" | "disqualifiers" | "reasons">;

const OUTLINE_DOCTOR_SYSTEM =
  "Bạn là Outline Doctor khó tính của kênh truyện audio chuyện đời: người phản biện KẾ HOẠCH truyện (hồ sơ do Story Architect dựng), KHÔNG phải tác giả — không tự viết lại hồ sơ. Chấm từng trục thật, không nương tay; chỉ ra chỗ yếu đủ cụ thể để Architect sửa được.";

/** Đầu vào prompt chấm dàn ý: hồ sơ dạng chữ và bài học cấu trúc từ truyện mẫu (nếu có). */
export type LifeOutlineDoctorPromptInput = { bibleText: string; referenceLesson?: string };

/** Prompt Outline Doctor: cùng 7 trục/trần với Script Doctor nhưng áp lên kế hoạch; văn phong, lời kể, hội thoại chưa tồn tại nên không chấm. */
export function lifeOutlineDoctorPrompt({ bibleText, referenceLesson }: LifeOutlineDoctorPromptInput): Prompt {
  const disqualifiers = LIFE_DISQUALIFIERS.map((d) => `- ${d.id}: ${d.label}`).join("\n");
  const tropes = LIFE_FORBIDDEN_TROPES.map((trope) => `- ${trope.label}`).join("\n");
  return {
    system: OUTLINE_DOCTOR_SYSTEM,
    prompt: `Chấm KẾ HOẠCH truyện chuyện đời dưới đây (chưa có bản viết) theo thang 100 gồm 7 trục, mỗi trục cho điểm nguyên từ 0 tới trần:
${lifeDoctorRubricText()}

Cách áp thang lên kế hoạch: chữ "kịch bản" trong tiêu chí hiểu là kế hoạch truyện (tiền đề, nhân vật, 5 hồi và các sự việc từng hồi, bước ngoặt, manh mối, bí mật, cao trào, kết). KHÔNG chấm văn phong, lời kể, hội thoại, độ dài chữ — chưa có bản viết. Trục retention: đếm các sự việc làm tình thế đổi trong events của 5 hồi (khoảng ${LIFE_TURNS_TARGET} là chuẩn), ghi vào turnCount; dưới 10 thì trừ ít nhất 2 điểm retention. Trục escalation: đếm các lần đối đầu thật sự (cần 4–5) và xét mỗi lần đổi được yếu tố nào. Trục agency/climax: bước ngoặt lớn nhất ở hồi ${LIFE_ACTS.length - 1} phải do chính nhân vật chính hành động.

LOẠI NGAY (dính một mục là trượt — ghi id vào disqualifiers và một nhận xét severity=critical):
${disqualifiers}

MÔ-TÍP CẤM (dính thì trừ ở trục originality, không trừ lại ở trục khác):
${tropes}

HỒ SƠ TRUYỆN CẦN CHẤM:
${bibleText}${referenceLesson ? `\n\nBẢN HỌC CẤU TRÚC:\n${referenceLesson}` : ""}

Trả về:
- axisReasons: một câu giải thích điểm đã cho cho từng trục.
- breakdown: đúng 7 khoá như trên, điểm nguyên, không vượt trần.
- findings: mỗi nhận xét đủ location (hồi / nhân vật / bước ngoặt), problem, severity (critical|major|minor), fix (hướng xử lý cụ thể trên hồ sơ — gợi ý, không viết lại hồ sơ). Mỗi trục dưới trần cần ít nhất một nhận xét nói rõ vì sao mất điểm.
- disqualifiers: id các lỗi LOẠI NGAY mắc phải (rỗng nếu không).`,
  };
}

/** Đầu vào `critiqueLifeOutline`: hồ sơ cần chấm và chuỗi AI (đã lọc tuyến miễn phí) của vai chấm. */
export type CritiqueLifeOutlineInput = { bible: LifeStoryBibleContent; routes: Route[] };

/** Outline Doctor chấm một lượt: điểm tổng do code cộng từ bảng điểm (không tin điểm model tự tính). */
export async function critiqueLifeOutline(ai: Ai, { bible, routes }: CritiqueLifeOutlineInput): Promise<LifeOutlineVerdict> {
  const verdict = await ai.generateJson({
    ...lifeOutlineDoctorPrompt({ bibleText: lifeBibleText(bible), referenceLesson: (await getLifeReference())?.lesson }),
    schema: lifeOutlineDoctorSchema,
    temperature: OUTLINE_DOCTOR_TEMPERATURE,
    tier: "quality",
    task: "story",
    role: "critic",
    routes,
    maxOutputTokens: OUTLINE_DOCTOR_MAX_OUTPUT_TOKENS,
  });
  return {
    ...verdict,
    reasons: doctorReasons(verdict.disqualifiers, verdict.findings),
    score: lifeDoctorScore(verdict.breakdown, verdict.disqualifiers),
  };
}

/** Đầu vào sửa hồ sơ: hồ sơ vừa chấm và nhận xét của Outline Doctor về nó. */
export type LifeOutlineRevisionPromptInput = { bible: LifeStoryBibleContent; verdict: Pick<LifeDoctorRevisionNotes, "findings"> };

/** Prompt Architect sửa hồ sơ theo nhận xét critical/major: đưa hồ sơ hiện tại dạng JSON, yêu cầu trả LẠI hồ sơ đầy đủ. */
export function lifeOutlineRevisionPrompt({ bible, verdict }: LifeOutlineRevisionPromptInput): Prompt {
  const tasks = listLifeRevisionTasks({ findings: verdict.findings });
  return {
    system: ARCHITECT_SYSTEM,
    prompt: `Outline Doctor đã chấm hồ sơ truyện dưới đây và chỉ ra các lỗi. Sửa hồ sơ để khắc phục TẤT CẢ lỗi, giữ phần đã ổn (tên, quan hệ, dữ kiện không liên quan lỗi).

Việc phải sửa:
${tasks.map((task, index) => `${index + 1}. ${task}`).join("\n")}

Hồ sơ hiện tại (JSON):
${JSON.stringify(bible)}

Trả LẠI hồ sơ ĐẦY ĐỦ (mọi khoá như hồ sơ hiện tại, không bỏ khoá nào), vẫn giữ ràng buộc cấu trúc: đúng ${LIFE_ACTS.length} hồi, tổng khoảng ${LIFE_TURNS_TARGET} nhịp (±3) với hồi 1 có ít nhất 2 nhịp, ít nhất 3 bước ngoặt có setupAct nhỏ hơn revealAct, manh mối plantAct không muộn hơn revealAct, 2–8 nhân vật có điểm yếu; không dính MÔ-TÍP CẤM. Hồ sơ là dữ kiện cho người viết, không viết lời kể.`,
  };
}

/** Đầu vào `reviseLifeStoryBible`. */
export type ReviseLifeStoryBibleInput = LifeOutlineRevisionPromptInput & { routes: Route[] };

/**
 * Architect sửa hồ sơ theo nhận xét critical/major của Outline Doctor.
 *
 * @returns Hồ sơ đầy đủ đã qua `lifeStoryBibleSchema`; `null` (không gọi AI) khi Doctor không chỉ ra lỗi critical/major nào để sửa.
 * @throws Lỗi AI/JSON sai schema — nơi gọi giữ bản đã chấm.
 */
export async function reviseLifeStoryBible(ai: Ai, { bible, verdict, routes }: ReviseLifeStoryBibleInput): Promise<LifeStoryBibleDraft | null> {
  if (!listLifeRevisionTasks({ findings: verdict.findings }).length) return null;
  return ai.generateJson({
    ...lifeOutlineRevisionPrompt({ bible, verdict }),
    schema: lifeStoryBibleSchema,
    temperature: REVISION_TEMPERATURE,
    tier: "quality",
    task: "story",
    role: "story-architect",
    routes,
    maxOutputTokens: REVISION_MAX_OUTPUT_TOKENS,
  });
}
