import type { RoutedTextProvider } from "@/lib/ai/types";
import { lifePublicTitleProblem } from "@/lib/story/life-publication-meta";
import { LifePublicationField } from "@/lib/story/enums/LifePublicationField.enum";
import { auditLifePublication, type LifePublicationCopy } from "./life-publication-audit";

/** Trường rỗng là lỗi kiểm định thường, còn lượt sửa. */
const BLANK_FIELD_ISSUE = "Trường đang trống, viết đầy đủ.";

/** Tên chủ kênh đọc được cho từng trường kiểm định. */
const OWNER_FIELD_LABELS: Record<LifePublicationField, string> = {
  [LifePublicationField.Title]: "Tiêu đề",
  [LifePublicationField.Description]: "Mô tả",
  [LifePublicationField.ThumbnailText]: "Ảnh B (chữ bìa chính)",
  [LifePublicationField.ThumbnailTextConfront]: "Ảnh A (chữ bìa đối đầu)",
  [LifePublicationField.ThumbnailTextReversal]: "Ảnh C (chữ bìa đảo chiều)",
  [LifePublicationField.TimestampLabels]: "Mốc thời gian",
};

/**
 * @param issues - Lỗi thô, có thể mang tiền tố tên trường.
 * @returns Lỗi đã đổi sang tên đọc được, bỏ dòng trùng.
 */
export function ownerFacingIssues(issues: readonly string[]): string[] {
  const labels = Object.entries(OWNER_FIELD_LABELS);
  const toOwnerLine = (issue: string) => {
    const [field, label] = labels.find(([name]) => issue.startsWith(`${name}:`)) ?? ["", ""];
    const line = `${label}${issue.slice(field.length)}`;

    return line;
  };
  const labelled = issues.map(toOwnerLine);

  return [...new Set(labelled)];
}

/**
 * @param field - Câu chữ ảnh.
 * @param caption - Nội dung AI trả.
 * @param validate - Ràng buộc khuôn.
 * @returns Lỗi khuôn kèm tên trường để biết thuộc ảnh nào.
 */
export function captionProblems(field: LifePublicationField, caption: string | undefined, validate: (caption: string) => string[]): string[] {
  const problems = validate(caption ?? "");

  return problems.map((problem) => `${field}: ${problem}`);
}

/** Bản đem kiểm định của một lượt sinh. */
interface FilledFieldsAudit {
  /** Lời kể của chương. */
  story: string;
  /** Bản đem kiểm, có thể còn trường rỗng. */
  draft: Partial<LifePublicationCopy>;
  /** Các trường cần kiểm. */
  fields: readonly LifePublicationField[];
  /** Bộ AI thay bộ định tuyến. */
  ai?: RoutedTextProvider;
}

/**
 * Kiểm định độc lập các trường có chữ; trường rỗng thành lỗi thay vì ném.
 * @param input - Truyện, bản đem kiểm và các trường.
 * @returns Lỗi của trường rỗng và kết luận kiểm định.
 */
export async function auditFilledFields({ story, draft, fields, ai }: FilledFieldsAudit): Promise<string[]> {
  const filled = fields.filter((field) => draft[field]?.trim());
  const blank = fields.filter((field) => !filled.includes(field));
  const blankIssues = blank.map((field) => `${field}: ${BLANK_FIELD_ISSUE}`);
  const auditIssues = filled.length ? await auditLifePublication({ story, draft, fields: filled, ai }) : [];

  return [...blankIssues, ...auditIssues];
}

/** Dữ liệu viết lại lỗi khi tiêu đề AI bị thay bằng tiêu đề chương. */
interface ReplacedTitle {
  /** Lỗi thô của lượt. */
  notes: readonly string[];
  /** Lỗi khuôn của tiêu đề AI, nếu có. */
  rejectedProblem: string | undefined;
  /** Tiêu đề chương sẽ được lưu. */
  title: string;
  /** Lời kể của chương. */
  story: string;
}

/**
 * Lỗi hiện cho chủ kênh phải nói về tiêu đề đang lưu, không phải tiêu đề đã bỏ.
 * @param replaced - Lỗi thô, tiêu đề bị bỏ và tiêu đề chương.
 * @returns Lỗi đã thay phần tiêu đề.
 */
export function replacedTitleIssues({ notes, rejectedProblem, title, story }: ReplacedTitle): string[] {
  const prefix = `${LifePublicationField.Title}:`;
  const others = notes.filter((note) => note !== rejectedProblem && !note.startsWith(prefix));
  const problem = lifePublicTitleProblem({ title, story });
  const replaced = `${prefix} Tiêu đề AI không đạt, đã thay bằng tiêu đề chương (chưa qua kiểm định AI).`;

  const chapterProblems = problem ? [`${prefix} ${problem}`] : [];
  const issues = [...others, replaced, ...chapterProblems];

  return issues;
}
