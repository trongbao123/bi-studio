// Outline Doctor chuyện đời: chấm HỒ SƠ truyện (kế hoạch) của Story Architect theo cùng thang 100 / 7 trục với Script Doctor, và dựng lượt
// Architect sửa hồ sơ theo nhận xét. Phần gọi AI một lượt; vòng lặp nhiều lượt + ghi job ở life-outline-rounds.ts.
import type { Ai, Prompt } from "./editor";
import { doctorReasons, lifeDoctorRubricText, lifeDoctorSchema, lifeDoctorScore, type LifeDoctorCritique } from "./life-doctor";
import { lifeBibleText, lifeStoryBibleSchema, type LifeArchitectInput, type LifeStoryBibleContent, type LifeStoryBibleDraft } from "./life-bible";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { lifeActs, lifeDisqualifiers } from "./life-direction";
import { listLifeRevisionTasks } from "./life-doctor-revision";
import { architectContext, architectSystem } from "./life-plot-options";
import { LIFE_TURNS_TARGET } from "./life";

const OUTLINE_DOCTOR_TEMPERATURE = 0.2;
const OUTLINE_DOCTOR_MAX_OUTPUT_TOKENS = 5000;
const REVISION_TEMPERATURE = 0.6;
const REVISION_MAX_OUTPUT_TOKENS = 12000;

/** Schema Outline Doctor: chỉ phần chấm điểm của Script Doctor (bảng điểm, lý do từng trục, nhận xét, lỗi loại ngay, số nhịp) — không có góp ý theo đoạn vì kế hoạch không có đoạn văn. */
export const lifeOutlineDoctorSchema = lifeDoctorSchema.pick({ turnCount: true, axisReasons: true, breakdown: true, findings: true, disqualifiers: true });

/** Kết quả chấm dàn ý: `score` do code cộng từ bảng điểm đã kẹp trần (trần dưới ngưỡng nếu dính lỗi loại ngay), `reasons` dựng từ lỗi loại ngay + nhận xét. */
export type LifeOutlineVerdict = Pick<LifeDoctorCritique, "score" | "turnCount" | "axisReasons" | "breakdown" | "findings" | "disqualifiers" | "reasons">;

/** Hồ sơ đưa cho AI đọc không cắt: mọi trường đã có trần độ dài ở schema nên tổng vẫn hữu hạn, và Doctor lẫn Architect phải thấy cùng một hồ sơ. */
const FULL_BIBLE_TEXT_MAX_CHARS = Number.POSITIVE_INFINITY;

/** Đầu vào prompt chấm dàn ý: hồ sơ dạng chữ và bối cảnh truyện (tiêu đề, dàn ý chủ kênh, số truyện, avoid, bài học cấu trúc). */
export type LifeOutlineDoctorPromptInput = { bibleText: string; story: LifeArchitectInput };

/** Prompt Outline Doctor: cùng 7 trục/trần với Script Doctor nhưng áp lên kế hoạch; văn phong, lời kể, hội thoại chưa tồn tại nên không chấm. */
export function lifeOutlineDoctorPrompt({ bibleText, story }: LifeOutlineDoctorPromptInput): Prompt {
  const disqualifiers = lifeDisqualifiers().map((d) => `- ${d.id}: ${d.label}`).join("\n");
  const acts = lifeActs();
  const prompt = promptText(LifePromptKey.OutlineDoctorPrompt, {
    rubric: lifeDoctorRubricText(),
    context: architectContext(story),
    turns: String(LIFE_TURNS_TARGET),
    lastAct: String(acts.length - 1),
    disqualifiers,
    bibleText,
  });

  return { system: promptText(LifePromptKey.OutlineDoctorSystem), prompt };
}

/** Đầu vào `critiqueLifeOutline`: hồ sơ cần chấm và bối cảnh truyện. */
export type CritiqueLifeOutlineInput = { bible: LifeStoryBibleContent; story: LifeArchitectInput };

/** Outline Doctor chấm một lượt: điểm tổng do code cộng từ bảng điểm (không tin điểm model tự tính). */
export async function critiqueLifeOutline(ai: Ai, { bible, story }: CritiqueLifeOutlineInput): Promise<LifeOutlineVerdict> {
  const verdict = await ai.generateJson({
    ...lifeOutlineDoctorPrompt({ bibleText: lifeBibleText(bible, FULL_BIBLE_TEXT_MAX_CHARS), story }),
    schema: lifeOutlineDoctorSchema,
    temperature: OUTLINE_DOCTOR_TEMPERATURE,
    tier: "quality",
    job: "outline-doctor",
    maxOutputTokens: OUTLINE_DOCTOR_MAX_OUTPUT_TOKENS,
  });
  return {
    ...verdict,
    reasons: doctorReasons(verdict.disqualifiers, verdict.findings),
    score: lifeDoctorScore(verdict.breakdown, verdict.disqualifiers),
  };
}

/** Đầu vào sửa hồ sơ: hồ sơ vừa chấm và nhận xét của Outline Doctor về nó. */
export type LifeOutlineRevisionPromptInput = {
  bible: LifeStoryBibleContent;
  story: LifeArchitectInput;
  verdict: Pick<LifeOutlineVerdict, "findings" | "disqualifiers">;
};

/** Việc phải sửa: mỗi lỗi loại ngay (kể cả khi model không kèm nhận xét critical) rồi các nhận xét critical/major. */
export function listOutlineRevisionTasks({ findings, disqualifiers }: LifeOutlineRevisionPromptInput["verdict"]): string[] {
  const labelOf = (id: string): string => lifeDisqualifiers().find((d) => d.id === id)?.label ?? id;
  const disqualified = disqualifiers.map((id) => promptText(LifePromptKey.OutlineDisqualifiedTask, { label: labelOf(id) }));

  return [...disqualified, ...listLifeRevisionTasks({ findings })];
}

/** Prompt Architect sửa hồ sơ: cùng bối cảnh lúc dựng (tiêu đề, dàn ý, kiểu kết, người kể, avoid, mô-típ cấm), hồ sơ hiện tại dạng JSON, yêu cầu trả LẠI hồ sơ đầy đủ và giữ hướng đã chọn. */
export function lifeOutlineRevisionPrompt({ bible, story, verdict }: LifeOutlineRevisionPromptInput): Prompt {
  const tasks = listOutlineRevisionTasks(verdict);
  const taskLines = tasks.map((task, index) => `${index + 1}. ${task}`).join("\n");
  const prompt = promptText(LifePromptKey.OutlineRevisionPrompt, {
    context: architectContext(story),
    tasks: taskLines,
    bibleJson: JSON.stringify(bible),
    actCount: String(lifeActs().length),
    turns: String(LIFE_TURNS_TARGET),
  });

  return { system: architectSystem(), prompt };
}

/** Đầu vào `reviseLifeStoryBible`. */
export type ReviseLifeStoryBibleInput = LifeOutlineRevisionPromptInput;

/**
 * Architect sửa hồ sơ theo nhận xét critical/major của Outline Doctor.
 *
 * @returns Hồ sơ đầy đủ đã qua `lifeStoryBibleSchema`; `null` (không gọi AI) khi không có lỗi loại ngay lẫn nhận xét critical/major nào để sửa.
 * @throws Lỗi AI/JSON sai schema — nơi gọi giữ bản đã chấm.
 */
export async function reviseLifeStoryBible(ai: Ai, { bible, story, verdict }: ReviseLifeStoryBibleInput): Promise<LifeStoryBibleDraft | null> {
  if (!listOutlineRevisionTasks(verdict).length) return null;
  return ai.generateJson({
    ...lifeOutlineRevisionPrompt({ bible, story, verdict }),
    schema: lifeStoryBibleSchema,
    temperature: REVISION_TEMPERATURE,
    tier: "quality",
    job: "story-architect",
    maxOutputTokens: REVISION_MAX_OUTPUT_TOKENS,
  });
}
