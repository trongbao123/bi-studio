import { PROMPT_KEYS } from "@/lib/prompts/registry";
import { PromptKind } from "@/lib/prompts/enums/PromptKind.enum";
import type { PromptEntries, PromptValue } from "@/lib/prompts/store";
import { lifeFixtureOverrides } from "./life-pack";

/** Số phần tử mỗi danh sách trong fixture. */
export const FIXTURE_LIST_SIZE = 3;

/** Pack GIẢ cho test: mỗi khoá là marker `[khoá]` kèm biến, không có nội dung prompt thật. */
export function buildFixturePack(): PromptEntries {
  const pack: Record<string, PromptValue> = {};
  for (const [key, spec] of Object.entries(PROMPT_KEYS)) {
    if (spec.kind === PromptKind.Text) {
      const placeholders = spec.vars.map(name => `{{${name}}}`).join(" ");
      pack[key] = { t: `[${key}] ${placeholders}`.trim() };
      continue;
    }
    pack[key] = { list: Array.from({ length: FIXTURE_LIST_SIZE }, (_item, index) => `[${key}#${index + 1}]`) };
  }

  return { ...pack, ...lifeFixtureOverrides() };
}
