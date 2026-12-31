import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { exitWhenUsageSettled } from "@/lib/ai/job-usage";
import { loadPromptPack } from "@/lib/prompts/store";
import { loadSecrets } from "@/lib/secrets";
import { episodeTag, uploadFiles } from "./episode-files";
import { STAGES, type StageContext } from "./stages";
import { databaseDesk, trialDesk, type FailureReport } from "./video-state";

const STAGES_USING_AI: readonly string[] = ["nhan-viec", "chia-canh", "viet-chu"];

function contextFromEnvironment(): StageContext {
  const { VIDEO_ID = "", EPISODE_KEY = "", GITHUB_RUN_ID = "", RUN_URL = "" } = process.env;
  const tag = episodeTag(VIDEO_ID);
  const isTrial = tag === VIDEO_ID;
  if (!isTrial && !RUN_URL) {
    throw new Error("Thiếu RUN_URL.");
  }

  const desk = isTrial ? trialDesk(tag) : databaseDesk({ videoId: Number(VIDEO_ID), runUrl: RUN_URL });

  return { desk, videoId: VIDEO_ID, tag, key: EPISODE_KEY, runId: GITHUB_RUN_ID };
}

/** Để lại lý do trên release cho job cuối đọc, phòng khi DB không ghi được ngay. */
async function leaveReason({ tag, runId }: StageContext, name: string, { step, reason }: FailureReport): Promise<void> {
  const directory = await mkdtemp(path.join(tmpdir(), "loi-"));
  const file = path.join(directory, `loi-${runId}-${name}.txt`);
  await writeFile(file, `${step}\n${reason}`);
  await uploadFiles({ tag, files: [file] });
}

/**
 * Chạy một bước của bộ dựng trinh thám; hỏng thì ghi lý do lên web và release.
 * Log Actions công khai nên chỉ in tên bước, lý do chi tiết nằm ở web.
 * @param name - tên bước trong STAGES
 * @throws Error khi bước không tồn tại hoặc bị hỏng
 */
export async function runStage(name: string): Promise<void> {
  if (!Object.hasOwn(STAGES, name)) {
    throw new Error(`Không có bước "${name}".`);
  }

  const { label, run } = STAGES[name];
  const context = contextFromEnvironment();
  try {
    if (STAGES_USING_AI.includes(name)) {
      await loadSecrets(true);
      await loadPromptPack();
    }

    await run(context);
  } catch (error) {
    const failure = { step: label, reason: error instanceof Error ? error.message : String(error) };
    await leaveReason(context, name, failure).catch(() => console.error("Chưa cất được lý do lên release."));
    await context.desk.fail(failure).catch(() => console.error("Chưa ghi được lý do lên web, job cuối sẽ ghi."));
    throw new Error(`Bước "${label}" hỏng, lý do ghi ở trang video.`, { cause: error });
  }
}

const [, entryFile = "", stageName = ""] = process.argv;
if (entryFile.replaceAll("\\", "/").endsWith("/detective/step.ts")) {
  runStage(stageName).then(
    () => exitWhenUsageSettled(0),
    (error: unknown) => {
      const reason = error instanceof Error ? error.message : "Hỏng";

      console.error(reason);
      void exitWhenUsageSettled(1);
    },
  );
}
