import { PROMPT_PLACEHOLDER_SOURCE } from "./constants/prompt-pack.constant";
import { PromptPackError } from "./errors";

/** Giá trị biến đã định dạng sẵn thành chuỗi ở code. */
export type PromptVars = Readonly<Record<string, string>>;

/** Tên các biến `{{ten}}` xuất hiện trong template, không trùng, theo thứ tự xuất hiện. */
export function placeholderNames(template: string): string[] {
  const names = new Set<string>();
  for (const match of template.matchAll(new RegExp(PROMPT_PLACEHOLDER_SOURCE, "g"))) names.add(match[1]);

  return [...names];
}

/**
 * Thay `{{ten}}` bằng giá trị. Thiếu biến, biến thừa so với template, hoặc biến ngoài `allowed` đều ném `PromptPackError`
 * để chuỗi `{{x}}` không bao giờ tới AI.
 */
export function renderTemplate(template: string, vars: PromptVars, allowed?: readonly string[]): string {
  const used = placeholderNames(template);
  const missing = used.filter(name => !(name in vars));
  const supplied = Object.keys(vars);
  const extra = supplied.filter(name => !used.includes(name) || (allowed !== undefined && !allowed.includes(name)));

  if (missing.length) throw new PromptPackError(`Thiếu biến cho template: ${missing.join(", ")}`);
  if (extra.length) throw new PromptPackError(`Biến thừa hoặc không được phép: ${extra.join(", ")}`);

  return template.replace(new RegExp(PROMPT_PLACEHOLDER_SOURCE, "g"), (_whole, name: string) => vars[name]);
}
