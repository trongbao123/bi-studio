import { ownerRewriteInstruction } from "./owner-feedback";
// Sửa toàn truyện chuyện đời theo phản biện Script Doctor: mọi lỗi critical/major, góp ý theo đoạn và chỗ lệch hồ sơ
// được sửa trong cùng một lượt bằng cách thay đúng các đoạn liên quan — lỗi mốc thời gian, nhân quả thường trải qua nhiều hồi.
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { mergeRevisedParagraphs, reviseScriptSchema, type Ai, type Prompt, type ScriptIssue } from "./editor";
import type { LifeDoctorFinding } from "./life-doctor";
import { lifeStyleMaster } from "./life-direction";
import { splitParagraphs } from "./paragraphs";

const BLOCKING_SEVERITIES: ReadonlySet<LifeDoctorFinding["severity"]> = new Set(["critical", "major"]);
const REVISION_TEMPERATURE = 0.5;
const REVISION_MAX_OUTPUT_TOKENS = 16000;

/** Phản biện Doctor dùng để sửa: nhận xét cấu trúc, góp ý theo đoạn, chỗ lệch hồ sơ (các trường đều có thể vắng). */
export type LifeDoctorRevisionNotes = {
  findings?: readonly Partial<LifeDoctorFinding>[];
  issues?: readonly ScriptIssue[];
  bibleConflicts?: readonly string[];
  /** Hồi yếu nhất Doctor chỉ ra; nơi nhận việc không có vị trí khi sửa theo hồi. */
  weakestAct?: { act: number } | null;
};

/** Đầu vào sửa toàn truyện: kịch bản đã chấm, phản biện, hồ sơ truyện, và luật kênh. */
export type ReviseWholeLifeScriptInput = {
  text: string;
  notes: LifeDoctorRevisionNotes;
  storyBibleText?: string;
  rules: readonly string[];
};

/** Dựng danh sách việc phải sửa: nhận xét critical/major trước, rồi góp ý theo đoạn và chỗ lệch hồ sơ; rỗng khi Doctor không chỉ ra lỗi nào. */
export function listLifeRevisionTasks(notes: LifeDoctorRevisionNotes): string[] {
  const blockingFindings = (notes.findings ?? [])
    .filter((finding) => finding.severity && BLOCKING_SEVERITIES.has(finding.severity))
    .map((finding) => `[${finding.severity}] ${finding.location ?? ""} — ${finding.problem ?? ""} → ${finding.fix ?? ""}`);
  const paragraphIssues = (notes.issues ?? []).map((issue) => `[đoạn ${issue.para}] (${issue.kind}) ${issue.note}`);
  const bibleConflicts = (notes.bibleConflicts ?? []).map((conflict) => `[lệch hồ sơ] ${conflict}`);
  return [...blockingFindings, ...paragraphIssues, ...bibleConflicts];
}

/** Prompt tác giả sửa toàn truyện: đưa cả kịch bản đánh số đoạn, danh sách việc phải sửa, chỉ trả các đoạn thay thế. */
export function buildLifeRevisionPrompt(o: ReviseWholeLifeScriptInput, tasks: readonly string[]): Prompt {
  const paras = splitParagraphs(o.text);
  const script = paras.map((para, index) => `[${index}] ${para}`).join("\n\n");

  return renderLifeRevisionPrompt(o, tasks, script);
}

/** Dựng prompt sửa từ phần `script` đã đánh số đoạn (cả truyện hoặc một hồi kèm tóm tắt hồi khác). */
export function renderLifeRevisionPrompt(o: Pick<ReviseWholeLifeScriptInput, "storyBibleText" | "rules">, tasks: readonly string[], script: string): Prompt {
  const styleMaster = lifeStyleMaster();
  const taskLines = tasks.map((task, index) => `${index + 1}. ${task}`).join("\n");
  const bibleText = o.storyBibleText ?? "Chưa có hồ sơ";
  const baseSystem = promptText(LifePromptKey.RevisionSystem, { styleMaster });
  const ownerNote = ownerRewriteInstruction.getStore()?.body;
  const ownerInstruction = ownerNote ? `\n\nChỉ dẫn ưu tiên cao nhất của chủ kênh\n${ownerNote}` : "";
  const system = baseSystem + ownerInstruction;
  const rules = o.rules.join("\n");
  const prompt = promptText(LifePromptKey.RevisionPrompt, { tasks: taskLines, bibleText, rules, script });

  return { system, prompt };
}

/**
 * Sửa toàn truyện theo phản biện Doctor và trả kịch bản đã ghép các đoạn thay thế.
 *
 * @returns Văn bản gốc nguyên vẹn khi Doctor không chỉ ra lỗi nào hoặc tác giả không trả đoạn hợp lệ — nơi gọi so chuỗi để biết có đổi không.
 * @throws Lỗi AI (kể cả `QuotaExhaustedError`) được ném lại cho nơi gọi quyết định giữ bản đã chấm.
 */
export async function reviseWholeLifeScript(ai: Ai, o: ReviseWholeLifeScriptInput): Promise<string> {
  const tasks = listLifeRevisionTasks(o.notes);
  if (!tasks.length) return o.text;
  const revision = await ai.generateJson({
    ...buildLifeRevisionPrompt(o, tasks),
    schema: reviseScriptSchema,
    temperature: REVISION_TEMPERATURE,
    maxOutputTokens: REVISION_MAX_OUTPUT_TOKENS,
    job: "script-doctor",
    tier: "quality",
  });
  return mergeRevisedParagraphs({ text: o.text, revisions: revision?.paragraphs ?? [] });
}
