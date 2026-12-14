import { sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { PROMPT_DB_KEY_PREFIX } from "@/lib/prompts/constants/prompt-pack.constant";
import { PROMPT_KEYS } from "@/lib/prompts/registry";
import { invalidPromptKeys, loadPromptPack } from "@/lib/prompts/store";
import { runScript } from "./prompts-run";
import { readPrivatePack } from "./prompts-private-file";

/** Tham số `--only <tiền tố>` giới hạn khoá cần seed (vd `life.`); bỏ trống thì seed mọi khoá file private có. */
function onlyPrefix(): string {
  const index = process.argv.indexOf("--only");

  return index >= 0 ? (process.argv[index + 1] ?? "") : "";
}

/** Upsert các khoá `prompt:*` từ file private vào `app_settings`; không sửa/xoá khoá khác. Không in nội dung. */
async function seed(): Promise<void> {
  const prefix = onlyPrefix();
  const entries = Object.entries(readPrivatePack()).filter(([name]) => name.startsWith(prefix));
  const rejected = invalidPromptKeys(Object.fromEntries(entries));
  if (rejected.length) throw new Error(`File private có khoá không thuộc registry hoặc sai loại/biến: ${rejected.join(", ")}`);

  const rows = entries.map(([name, value]) => ({ key: `${PROMPT_DB_KEY_PREFIX}${name}`, value }));
  if (rows.length) {
    await db()
      .insert(appSettings)
      .values(rows)
      .onConflictDoUpdate({ target: appSettings.key, set: { value: sql`excluded.value`, updatedAt: sql`now()` } });
  }
  const scope = prefix ? ` (tiền tố ${prefix})` : "";
  console.log(`prompts:seed đã ghi ${entries.length} khoá${scope}`);
  await loadPromptPack({ fresh: true });
}

runScript(seed);
