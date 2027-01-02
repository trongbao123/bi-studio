import { appendFile } from "node:fs/promises";

import { textProvider } from "@/lib/ai";
import { exitWhenUsageSettled } from "@/lib/ai/job-usage";
import { loadPromptPack } from "@/lib/prompts/store";
import { loadSecrets } from "@/lib/secrets";

import { auditCover } from "./cover-audit";
import { pendingCovers, type PendingCover } from "./cover-audit-desk";
import { coverFingerprint, shouldAudit } from "./cover-audit-policy";

const CHECK_MODE = "check";

function isWaiting({ title, thumbnailId, mark }: PendingCover): boolean {
  const fingerprint = coverFingerprint({ title, thumbnailId });

  return shouldAudit({ mark, fingerprint });
}

async function reportPending(): Promise<void> {
  await loadPromptPack();
  const covers = await pendingCovers();
  const waiting = covers.filter(isWaiting);
  const line = `pending=${waiting.length > 0 ? waiting.length : ""}`;
  console.log(line);
  const githubOutputPath = process.env.GITHUB_OUTPUT;
  if (githubOutputPath) {
    await appendFile(githubOutputPath, `${line}\n`);
  }
}

async function auditPending(): Promise<void> {
  await loadSecrets(true);
  await loadPromptPack();
  const ai = textProvider();
  const covers = await pendingCovers();
  for (const pending of covers) {
    const outcome = await auditCover({ pending, ai });
    console.log(`video ${pending.videoId}: ${outcome}`);
  }
}

const [, entryFile = "", mode = ""] = process.argv;
if (entryFile.replaceAll("\\", "/").endsWith("/detective/cover-audit-step.ts")) {
  const job = mode === CHECK_MODE ? reportPending : auditPending;
  job().then(
    () => exitWhenUsageSettled(0),
    (error: unknown) => {
      const reason = error instanceof Error ? error.name : "Hỏng";

      console.error(reason);
      void exitWhenUsageSettled(1);
    },
  );
}
