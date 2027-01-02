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
import { readSources, SourceShortageError, type ArticleSources } from "./article-fetch";
import { BUILD_WORKFLOW, DEFAULT_BRANCH, MAX_STORIES_PER_RUN } from "./constants/true-life.constant";
import { WriterStep } from "./enums/WriterStep.enum";
import { isAbandoned, pickStory, TRUE_STORIES, type TrueStory } from "./story-shelf";
import { isWriterSwitchedOn } from "./switch";
import { writeEpisode, type Draft } from "./write-script";
import {
  dropBlockNotice,
  isChannelOn,
  loadBlockNotice,
  loadDrafts,
  saveBlockNotice,
  saveDraft,
  storeEpisode,
  strandedVideos,
  stuckEpisodes,
  writerBlock,
  type StoryRecord,
} from "./writer-desk";

const run = promisify(execFile);

/** Bước đang chạy, để báo khi lượt viết hỏng. */
const current = { step: WriterStep.Check };

/** Lượt viết một chuyện. */
type WriteRequest = {
  /** Chuyện trên kệ. */
  story: TrueStory;
  /** Sổ nháp hiện có. */
  record: StoryRecord;
  /** Bài nguồn của chuyện. */
  reading: ArticleSources;
};

/** Kết quả tìm chuyện đọc được đủ bài. */
type Selection = {
  /** Chuyện sẽ viết; null khi không chuyện nào đọc được. */
  chosen: WriteRequest | null;
  /** Chuyện đã thử mà thiếu bài. */
  shortages: TrueStory[];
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

async function readArticles({ key, sources }: TrueStory): Promise<ArticleSources | null> {
  try {
    return await readSources({ urls: sources });
  } catch (error) {
    if (!(error instanceof SourceShortageError)) {
      throw error;
    }

    console.log(`Chuyện ${key}: chưa đủ bài đọc được, để lượt sau.`);

    return null;
  }
}

async function findReadable(drafts: Record<string, StoryRecord>): Promise<Selection> {
  const shortages: TrueStory[] = [];
  while (shortages.length < MAX_STORIES_PER_RUN) {
    const untried = TRUE_STORIES.filter((candidate) => !shortages.includes(candidate));
    const story = pickStory(untried, drafts);
    if (!story) {
      break;
    }

    const record = drafts[story.key] ?? { sections: [] };

    current.step = WriterStep.Read;
    const reading = record.reading ?? (await readArticles(story));
    if (reading) {
      const chosen = { story, record, reading };

      return { chosen, shortages };
    }

    shortages.push(story);
  }

  return { chosen: null, shortages };
}

async function chargeShortage(story: TrueStory, record: StoryRecord = { sections: [] }): Promise<void> {
  const { stalls = 0 } = record;
  const charged = { ...record, stalls: stalls + 1 };
  await saveDraft(story.key, charged);
  if (isAbandoned(charged)) {
    await notify(`Chuyện thật "${story.key}" thiếu bài đọc quá số lần, máy đã bỏ qua.`);
  }
}

function resumeDraft({ reading, plan, sections = [], isPolished }: StoryRecord): Draft {
  const isGrounded = reading !== undefined;
  if (!isGrounded) {
    return { sections: [] };
  }

  return { plan, sections, isPolished };
}

async function write({ story, record, reading }: WriteRequest) {
  const { failures = 0, stalls = 0 } = record;
  const draft = resumeDraft(record);
  const ai = new WatchedProvider(textProvider());
  let latest = draft;
  const save = async (written: Draft) => {
    latest = written;
    const hasProgress = progressOf(written) > progressOf(draft);
    const counters = hasProgress ? { failures: 0, stalls: 0 } : { failures, stalls };
    await saveDraft(story.key, { ...counters, ...written, reading });
  };

  if (!record.reading) {
    await save(draft);
  }

  current.step = WriterStep.Write;
  try {
    return await writeEpisode({ ai, story, source: reading.source, draft, save });
  } catch (error) {
    const lastError = error instanceof Error ? error.message : String(error);
    const hasProgress = progressOf(latest) > progressOf(draft);
    const blamed = ai.hasAnswered ? { failures: failures + 1, stalls } : { failures, stalls: stalls + 1 };
    const counters = hasProgress ? { failures: 0, stalls: 0 } : blamed;
    await saveDraft(story.key, { ...latest, ...counters, reading, lastError });
    if (isAbandoned(counters)) {
      await notify(`Chuyện thật "${story.key}" hỏng quá số lần, máy đã bỏ qua.`);
    }

    throw error;
  }
}

async function produceEpisode(): Promise<void> {
  current.step = WriterStep.Pick;
  const drafts = await loadDrafts();
  const { chosen, shortages } = await findReadable(drafts);
  if (!chosen) {
    const isShelfExhausted = shortages.length === 0;
    if (isShelfExhausted) {
      await notify("Kệ chuyện có thật đã hết chuyện để viết.");
    }

    return;
  }

  for (const story of shortages) {
    await chargeShortage(story, drafts[story.key]);
  }

  await requirePrompts();
  const episode = await write(chosen);
  const lateBlock = await writerBlock();
  if (lateBlock) {
    console.log(lateBlock);

    return;
  }

  current.step = WriterStep.Store;
  const story = { ...chosen.story, sources: chosen.reading.urls };
  const videoId = await storeEpisode({ ...episode, story });

  current.step = WriterStep.Build;
  await startBuild(videoId);
}

async function reportStuck(isBlocked: boolean): Promise<void> {
  const stuck = isBlocked ? await stuckEpisodes() : [];
  if (stuck.length === 0) {
    await dropBlockNotice();

    return;
  }

  const summary = stuck.map(({ id, status }) => `${id} (${status})`).join(", ");
  const reported = await loadBlockNotice();

  if (summary === reported) {
    return;
  }

  await notify(`Máy viết chuyện có thật đang nghỉ vì đủ tập chờ, trong đó có tập kẹt: ${summary}. Để gỡ, hãy duyệt/đăng hoặc dựng lại các video này.`);
  await saveBlockNotice(summary);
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
  current.step = WriterStep.Check;
  if (await isResting()) {
    console.log("Máy viết chuyện có thật đang nghỉ.");

    return;
  }

  await restartStranded();
  const block = await writerBlock();
  const isBlocked = block !== null;
  await reportStuck(isBlocked);
  if (block) {
    console.log(block);

    return;
  }

  await produceEpisode();
}

async function reportFailure(error: unknown): Promise<void> {
  const errorClass = error instanceof Error ? error.constructor.name : typeof error;
  console.error(`Lượt viết hỏng ở bước ${current.step} (${errorClass}), phần đã viết được giữ cho lượt sau.`);
  await notify("Lượt viết chuyện có thật hỏng, xem nhật ký trên GitHub.").catch(() => console.error("Chưa gửi được thông báo."));
  await exitWhenUsageSettled(1);
}

const [, entryFile = ""] = process.argv;
const isEntry = entryFile.replaceAll("\\", "/").endsWith("/true-life/run.ts");
if (isEntry) {
  runWriter().then(() => exitWhenUsageSettled(0), reportFailure);
}
