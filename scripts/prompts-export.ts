import { like } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { PROMPT_DB_KEY_PREFIX, PROMPT_DB_LIKE_PATTERN } from "@/lib/prompts/constants/prompt-pack.constant";
import type { PromptEntries, PromptValue } from "@/lib/prompts/store";
import { runScript } from "./prompts-run";
import { privatePackPath, writePrivatePack } from "./prompts-private-file";

/** Sao lưu pack từ DB ra file private (chmod 600). Không in nội dung. */
async function exportPack(): Promise<void> {
  const rows = await db().select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(like(appSettings.key, PROMPT_DB_LIKE_PATTERN));
  const entries: Record<string, PromptValue> = {};
  for (const row of rows) entries[row.key.slice(PROMPT_DB_KEY_PREFIX.length)] = row.value as PromptValue;
  const pack: PromptEntries = entries;
  writePrivatePack(pack);
  console.log(`prompts:export ${rows.length} khoá → ${privatePackPath()}`);
}

runScript(exportPack);
