import { sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { PROMPT_DB_KEY_PREFIX } from "@/lib/prompts/constants/prompt-pack.constant";
import { DEFAULT_LIFE_META_PLAYBOOK_KEY } from "@/lib/story/constants/life-meta-playbook.constant";
import { invalidPromptKeys, loadPromptPack } from "@/lib/prompts/store";
import { runScript } from "./prompts-run";
import { readPrivateLifeMetaPlaybook, readPrivatePack } from "./prompts-private-file";

/** Tham số `--only <tiền tố>` giới hạn khoá cần seed (vd `life.`); bỏ trống thì seed mọi khoá file private có. */
function onlyPrefix(): string {
  const index = process.argv.indexOf("--only");

  return index >= 0 ? (process.argv[index + 1] ?? "") : "";
}

/** Seed toàn bộ ghi prompt và playbook trong cùng một lệnh upsert. --only chỉ chọn khoá prompt. */
async function seed(): Promise<void> {
  const prefix = onlyPrefix();
  const entries = Object.entries(readPrivatePack()).filter(([name]) => name.startsWith(prefix));
  const rejected = invalidPromptKeys(Object.fromEntries(entries));
  if (rejected.length) throw new Error(`File private có khoá không thuộc registry hoặc sai loại/biến: ${rejected.join(", ")}`);

  const rows: (typeof appSettings.$inferInsert)[] = entries.map(([name, value]) => ({ key: `${PROMPT_DB_KEY_PREFIX}${name}`, value }));
  if (!prefix) {
    rows.push({ key: DEFAULT_LIFE_META_PLAYBOOK_KEY, value: readPrivateLifeMetaPlaybook() });
  }
  if (rows.length) {
    await db()
      .insert(appSettings)
      .values(rows)
      .onConflictDoUpdate({ target: appSettings.key, set: { value: sql`excluded.value`, updatedAt: sql`now()` } });
  }
  const scope = prefix ? ` (tiền tố ${prefix})` : "";
  console.log(`prompts:seed đã ghi ${rows.length} khoá${scope}`);
  await loadPromptPack({ fresh: true });
}

runScript(seed);
