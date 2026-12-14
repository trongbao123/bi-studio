import { z } from "zod";
import type { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";

/** Schema có mô tả đọc từ kho prompt, dựng trễ ở lần dùng đầu tiên (lúc import kho prompt chưa nạp). Cùng JSON schema với bản `.describe(chuỗi)`. */
export function lazyDescribed<T extends z.ZodType>(build: () => T, key: LifePromptKey): z.ZodLazy<T> {
  return z.lazy(() => build().describe(promptText(key)));
}
