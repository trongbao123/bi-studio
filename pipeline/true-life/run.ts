import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { textProvider } from "@/lib/ai";
import { exitWhenUsageSettled } from "@/lib/ai/job-usage";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import { notify } from "@/lib/notify";
import { TrueLifePromptKey } from "@/lib/prompts/enums/TrueLifePromptKey.enum";
import { absentPromptKeys, loadPromptPack, rejectedPromptKeys } from "@/lib/prompts/store";
import { loadSecrets } from "@/lib/secrets";
import { WatchedProvider } from "../detective/writer/watched-provider";
import { readSources, SourceShortageError } from "./article-fetch";
import { BUILD_WORKFLOW, DEFAULT_BRANCH } from "./constants/true-life.constant";
import { isAbandoned, pickStory, TRUE_STORIES, type TrueStory } from "./story-shelf";
import { isWriterSwitchedOn } from "./switch";
import { writeEpisode, type Draft } from "./write-script";
import { isChannelOn, loadDrafts, saveDraft, storeEpisode, strandedVideos, writerBlock, type StoryRecord } from "./writer-desk";

const run = promisify(execFile);

/** Lượt viết một chuyện. */
type WriteRequest = {
  /** Chuyện trên kệ. */
  story: TrueStory;
  /** Sổ nháp hiện có. */
  record: StoryRecord;
};

async function startBuild(videoId: number): Promise<void> {
  const branch = process.env.GITHUB_REF_NAME ?? DEFAULT_BRANCH;
  await run("gh", ["workflow", "run", BUILD_WORKFLOW, "--ref", branch, "-f", `video_id=${videoId}`]);
  console.log(`Đã gọi dựng video ${videoId}.`);
}

async function restartStranded(): Promise<void> {
  for (const videoId of await strandedVideos()) {
    await startBuild(videoId).catch(() => console.error(`Chưa gọi dựng lại được video ${videoId}.`));
  }
}

async function requirePrompts(): Promise<void> {
  await loadSecrets(true);
  await loadPromptPack();
  const keys = Object.values(TrueLifePromptKey);
  const faulty = [...absentPromptKeys(keys), ...rejectedPromptKeys(keys)];
  if (faulty.length > 0) {
    throw new Error(`Lời nhắc chưa dùng được: ${faulty.join(", ")}.`);
  }
}

function progressOf({ plan, sections = [], isPolished }: Partial<Draft>): number {
  const planSteps = plan ? 1 : 0;
  const polishSteps = isPolished ? 1 : 0;

  return planSteps + sections.length + polishSteps;
}

async function readArticles({ key, sources }: TrueStory) {
  try {
    return await readSources({ urls: sources });
  } catch (error) {
    if (!(error instanceof SourceShortageError)) {
      throw error;
    }

    console.log(`Chuyện ${key}: chưa đủ bài đọc được, để lượt sau.`);
    await notify(`Chuyện thật "${key}" chưa đủ bài báo đọc được, máy sẽ thử lại lượt sau.`);

    return null;
  }
}

async function write({ story, record }: WriteRequest) {
  const { failures = 0, stalls = 0, plan, sections = [], isPolished } = record;
  const draft: Draft = { plan, sections, isPolished };
  const ai = new WatchedProvider(textProvider());
  let latest = draft;
  const save = async (written: Draft) => {
    latest = written;
    await saveDraft(story.key, { failures, stalls, ...written });
  };

  try {
    const source = await readArticles(story);
    if (!source) {
      return null;
    }

    return await writeEpisode({ ai, story, source: source.source, draft, save });
  } catch (error) {
    const lastError = error instanceof Error ? error.message : String(error);
    const hasProgress = progressOf(latest) > progressOf(draft);
    const blamed = ai.hasAnswered ? { failures: failures + 1, stalls } : { failures, stalls: stalls + 1 };
    const counters = hasProgress ? { failures, stalls: 0 } : blamed;
    await saveDraft(story.key, { ...latest, ...counters, lastError });
    if (isAbandoned(counters)) {
      await notify(`Chuyện thật "${story.key}" hỏng quá số lần, máy đã bỏ qua.`);
    }

    throw error;
  }
}

async function produceEpisode(): Promise<void> {
  const drafts = await loadDrafts();
  const story = pickStory(TRUE_STORIES, drafts);
  if (!story) {
    await notify("Kệ chuyện có thật đã hết chuyện để viết.");

    return;
  }

  await requirePrompts();
  const record = drafts[story.key] ?? { sections: [] };
  const episode = await write({ story, record });
  if (!episode) {
    return;
  }

  const lateBlock = await writerBlock();
  if (lateBlock) {
    console.log(lateBlock);

    return;
  }

  const videoId = await storeEpisode({ ...episode, story });
  await startBuild(videoId);
}

async function isResting(): Promise<boolean> {
  const isPaused = await studioAiPaused();
  if (isPaused) {
    return true;
  }

  const isSwitchedOn = await isWriterSwitchedOn();

  return !isSwitchedOn || !(await isChannelOn());
}

/** Một lượt của máy viết chuyện có thật. */
export async function runWriter(): Promise<void> {
  if (await isResting()) {
    console.log("Máy viết chuyện có thật đang nghỉ.");

    return;
  }

  await restartStranded();
  const block = await writerBlock();
  if (block) {
    console.log(block);

    return;
  }

  await produceEpisode();
}

async function reportFailure(): Promise<void> {
  console.error("Lượt viết hỏng, phần đã viết được giữ cho lượt sau.");
  await notify("Lượt viết chuyện có thật hỏng, xem nhật ký trên GitHub.").catch(() => console.error("Chưa gửi được thông báo."));
  await exitWhenUsageSettled(1);
}

const [, entryFile = ""] = process.argv;
const isEntry = entryFile.replaceAll("\\", "/").endsWith("/true-life/run.ts");
if (isEntry) {
  runWriter().then(() => exitWhenUsageSettled(0), reportFailure);
}
