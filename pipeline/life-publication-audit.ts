import { z } from "zod";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { textProvider } from "@/lib/ai";
import { LIFE_PUBLICATION_AUDIT_SYSTEM, LIFE_PUBLICATION_FIELDS } from "@/lib/story/constants/life-publication.constant";
import { LifePublicationField } from "@/lib/story/enums/LifePublicationField.enum";

/** Bản sao dùng thật; ảnh cũ có thể chỉ lưu chữ trên phương án đã chọn. */
export interface LifePublicationCopy {
  /** Tiêu đề cuối cùng. */
  title: string;
  /** Văn xuôi trước footer và mốc máy ghép. */
  description: string;
  /** Câu in trên phương án B hoặc ảnh cũ được chọn. */
  thumbnailText: string;
  /** Câu in trên phương án A. */
  thumbnailTextConfront: string;
  /** Câu in trên phương án C. */
  thumbnailTextReversal: string;
  /** Các mốc đo được, nếu có. */
  timestampLabels?: string;
}

/** Chỉ kiểm các trường có bản sao thật, không tự điền bằng chứng còn thiếu. */
interface LifePublicationAuditInput {
  /** Nonpersisting preview provider; runtime keeps the normal routed provider. */
  ai?: RoutedTextProvider;
  /** Nguyên văn chapter.content. */
  story: string;
  /** Những trường có bằng chứng, sau mọi lựa chọn cuối cùng. */
  draft: Partial<LifePublicationCopy>;
  /** Mặc định là đủ năm trường của bản mới. */
  fields?: readonly LifePublicationField[];
  /** Tiêu đề cũ chỉ gợi đề tài khi làm riêng ảnh, không được coi là sự thật. */
  thematicContextTitle?: string;
}

/** Schema chỉ mục lỗi của mỗi trường, không cho thiếu kết luận đã yêu cầu. */
const auditSchema = z.object({
  title: z.array(z.string()), description: z.array(z.string()),
  thumbnailText: z.array(z.string()), thumbnailTextConfront: z.array(z.string()), thumbnailTextReversal: z.array(z.string()),
  timestampLabels: z.array(z.string()),
});

/** Loại prompt ảnh, tag và những trường không nằm trong phạm vi kiểm. */
export function lifePublicationCopyOf({ draft, fields = LIFE_PUBLICATION_FIELDS }: Pick<LifePublicationAuditInput, "draft" | "fields">): Partial<LifePublicationCopy> {
  const publication: Partial<LifePublicationCopy> = {};
  for (const field of fields) {
    publication[field] = draft[field];
  }

  return publication;
}

/** Một lượt biên tập độc lập, chặn khi kết luận hoặc bằng chứng bắt buộc còn thiếu. */
export async function auditLifePublication({ story, draft, fields = LIFE_PUBLICATION_FIELDS, thematicContextTitle, ai = textProvider() }: LifePublicationAuditInput): Promise<string[]> {
  if (!story.trim()) {
    throw new Error("Không có chapter.content để kiểm định metadata.");
  }

  const finalPublication = lifePublicationCopyOf({ draft, fields });
  const emptyField = Object.entries(finalPublication).find(([, value]) => !value?.trim());
  if (emptyField) {
    throw new Error(`Thiếu bản sao thực tế của trường ${emptyField[0]} để kiểm định.`);
  }

  const selectedFields = fields.map(field => [field, true as const]);
  const fieldMask = Object.fromEntries(selectedFields);
  const schema = auditSchema.pick(fieldMask);
  const prompt = JSON.stringify({ sourceStory: story, reviewFields: fields, finalPublication, thematicContextTitle });
  const findings = await ai.generateJson({ system: LIFE_PUBLICATION_AUDIT_SYSTEM, prompt, schema, temperature: 0, tier: "quality", job: "fact-check" });
  const audit = schema.parse(findings);
  const issues: string[] = [];
  for (const [field, problems] of Object.entries(audit)) {
    for (const problem of problems) {
      issues.push(`${field}: ${problem}`);
    }
  }

  return issues;
}
