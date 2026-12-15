import { LIFE_META_PLAYBOOK_FILE } from "@/lib/story/constants/life-meta-playbook.constant";
import { lifeMetaPlaybookSchema } from "@/lib/story/life-meta-playbook";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  PRIVATE_DIR_NAME,
  PRIVATE_FILE_MODE,
  PRIVATE_GOLDEN_DIR_NAME,
  PRIVATE_PACK_FILE_NAME,
  PROMPTS_FILE_ENV,
} from "@/lib/prompts/constants/prompt-pack.constant";
import type { PromptEntries } from "@/lib/prompts/store";

/** Đường dẫn file pack private: `$BI_PROMPTS_FILE` hoặc `~/.bi-studio-private/prompts.json`. */
export function privatePackPath(): string {
  return process.env[PROMPTS_FILE_ENV] ?? join(homedir(), PRIVATE_DIR_NAME, PRIVATE_PACK_FILE_NAME);
}

/** Thư mục golden private mặc định, nằm cạnh file pack. */
export function privateGoldenDir(): string {
  return join(dirname(privatePackPath()), PRIVATE_GOLDEN_DIR_NAME);
}

/** Đọc pack private; thiếu file thì ném lỗi chỉ nêu đường dẫn. */
export function readPrivatePack(path?: string): PromptEntries;
/** Pack chuyên biệt dùng schema riêng để xác thực dữ liệu từ file. */
export function readPrivatePack<T>(path: string, parse: (input: unknown) => T): T;
/** Đọc JSON một lần rồi áp schema của caller nếu có. */
export function readPrivatePack<T>(path = privatePackPath(), parse?: (input: unknown) => T): PromptEntries | T {
  if (!existsSync(path)) throw new Error(`Thiếu file pack private: ${path}`);

  const contents: unknown = JSON.parse(readFileSync(path, "utf8"));

  return parse ? parse(contents) : contents as PromptEntries;
}

/** Nguồn cho seed và kiểm rò, đặt cạnh pack prompt hoặc tại đường dẫn riêng. */
export function readPrivateLifeMetaPlaybook() {
  const path = process.env.BI_LIFE_META_PLAYBOOK_FILE ?? join(dirname(privatePackPath()), LIFE_META_PLAYBOOK_FILE);

  return readPrivatePack(path, value => lifeMetaPlaybookSchema.parse(value));
}

/** Ghi pack private (chmod 600, thư mục tự tạo), khoá sắp xếp để diff ổn định. */
export function writePrivatePack(entries: PromptEntries): void {
  const path = privatePackPath();
  const byName = Object.entries(entries).sort(([left], [right]) => (left < right ? -1 : 1));
  const sorted = Object.fromEntries(byName);

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(sorted, null, 1)}\n`, { mode: PRIVATE_FILE_MODE });
  chmodSync(path, PRIVATE_FILE_MODE);
}
