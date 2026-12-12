// Sửa toàn truyện chuyện đời theo phản biện Script Doctor: mọi lỗi critical/major, góp ý theo đoạn và chỗ lệch hồ sơ
// được sửa trong cùng một lượt bằng cách thay đúng các đoạn liên quan — lỗi mốc thời gian, nhân quả thường trải qua nhiều hồi.
import type { Route } from "@/lib/ai/routing";
import { mergeRevisedParagraphs, reviseScriptSchema, type Ai, type Prompt, type ScriptIssue } from "./editor";
import type { LifeDoctorFinding } from "./life-doctor";
import { LIFE_STYLE_MASTER } from "./life-direction";
import { splitParagraphs } from "./paragraphs";

const BLOCKING_SEVERITIES: ReadonlySet<LifeDoctorFinding["severity"]> = new Set(["critical", "major"]);
const REVISION_TEMPERATURE = 0.5;
const REVISION_MAX_OUTPUT_TOKENS = 16000;

/** Phản biện Doctor dùng để sửa: nhận xét cấu trúc, góp ý theo đoạn, chỗ lệch hồ sơ (các trường đều có thể vắng). */
export type LifeDoctorRevisionNotes = {
  findings?: readonly Partial<LifeDoctorFinding>[];
  issues?: readonly ScriptIssue[];
  bibleConflicts?: readonly string[];
  reasons?: readonly string[];
};

/** Đầu vào sửa toàn truyện: kịch bản đã chấm, phản biện, hồ sơ truyện, luật kênh và chuỗi AI được dùng. */
export type ReviseWholeLifeScriptInput = {
  text: string;
  notes: LifeDoctorRevisionNotes;
  storyBibleText?: string;
  rules: readonly string[];
  routes: Route[];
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
export function buildLifeRevisionPrompt(o: Omit<ReviseWholeLifeScriptInput, "routes">, tasks: readonly string[]): Prompt {
  const paras = splitParagraphs(o.text);
  return {
    system: `Bạn là tác giả chuyện đời đang sửa bản thảo theo phản biện Script Doctor. ${LIFE_STYLE_MASTER}`,
    prompt: `Sửa TẤT CẢ lỗi dưới đây trên toàn truyện, không bỏ lỗi nào. Lỗi mốc thời gian, số liệu, nhân quả phải sửa ở MỌI đoạn liên quan cho khớp nhau từ đầu tới cuối; lỗi nhịp/lặp thì gọt; lỗi nhân vật thụ động thì cho nhân vật chính tự quan sát, lựa chọn, hành động. Giữ cốt truyện, tên, giọng kể ngôi thứ nhất và độ dài tương đương.

Việc phải sửa:
${tasks.map((task, index) => `${index + 1}. ${task}`).join("\n")}

Hồ sơ truyện: ${o.storyBibleText ?? "Chưa có hồ sơ"}
Luật kênh:
${o.rules.join("\n")}

Kịch bản (đánh số đoạn 0-based):
${paras.map((para, index) => `[${index}] ${para}`).join("\n\n")}

Trả về paragraphs: CHỈ các đoạn cần thay, mỗi mục { para: số đoạn gốc, text: toàn văn đoạn mới }. Mỗi text là MỘT đoạn (không chèn dòng trống), không thêm/xoá đoạn, không trả đoạn không đổi.`,
  };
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
    task: "story",
    tier: "quality",
    role: "writer",
    routes: o.routes,
  });
  return mergeRevisedParagraphs({ text: o.text, revisions: revision?.paragraphs ?? [] });
}
