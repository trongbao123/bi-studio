import { QcPromptKey } from "@/lib/prompts/enums/QcPromptKey.enum";
import { promptText } from "@/lib/prompts/store";

/** Video đang QC radio. */
export interface RadioQcSubject {
  /** Tiêu đề video. */
  title: string;
  /** Ghi chú trả về của chủ kênh, nếu có. */
  returnNote?: string;
}

/** Bối cảnh QC gửi model, dùng chung cho mọi đường chấm video radio. */
export function radioQcContext({ title, returnNote }: RadioQcSubject): string {
  const parts = [title, promptText(QcPromptKey.RadioContext), returnNote];
  const present = parts.filter(Boolean);

  return present.join("\n");
}
