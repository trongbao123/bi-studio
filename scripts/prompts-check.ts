import { loadPromptPack } from "@/lib/prompts/store";
import { runScript } from "./prompts-run";

/** Nạp pack từ DB thật và kiểm đủ khoá registry; đỏ thì chặn merge/deploy. */
async function verifyPromptPack(): Promise<void> {
  await loadPromptPack({ fresh: true });
}

runScript(verifyPromptPack);
