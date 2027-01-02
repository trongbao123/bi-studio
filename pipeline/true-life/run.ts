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
import { BLOCK_NOTICE_KEY, BUILD_WORKFLOW, DEFAULT_BRANCH, SHELF_NOTICE_KEY } from "./constants/true-life.constant";
import { ShelfNotice } from "./enums/ShelfNotice.enum";
import { WriterStep } from "./enums/WriterStep.enum";
import { isAbandoned, pickStory, TRUE_STORIES, type TrueStory } from "./story-shelf";
import { readingProblems, type ArticleSources } from "./story-sources";
import { isWriterSwitchedOn } from "./switch";
import { writeEpisode, type Draft } from "./write-script";
import {
  dropNotice,
  isChannelOn,
  loadDrafts,
  loadNotice,
  saveDraft,
  saveNotice,
  storeEpisode,
  strandedVideos,
  stuckEpisodes,
  writerBlock,
  type StoryRecord,
} from "./writer-desk";

const run = promisify(execFile);

const current = { step: WriterStep.Check };

interface WriteRequest {
  story: TrueStory;
  record: StoryRecord;
  reading: ArticleSources;
}

interface Selection {
  chosen: WriteRequest | null;
  missingKeys: string[];
}

interface NoticeRequest {
  key: string;
  mark: string;
  message: string;
}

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
    const message = `Lời nhắc chưa dùng được: ${faulty.join(", ")}.`;
    console.error(message);
    throw new Error(message);
  }
}

function progressOf({ plan, sections = [], isPolished }: Partial<Draft>): number {
  const planSteps = plan ? 1 : 0;
  const polishSteps = isPolished ? 1 : 0;

  return planSteps + sections.length + polishSteps;
}

function surveyShelf(drafts: Record<string, StoryRecord>): Selection {
  const openStories = TRUE_STORIES.filter((story) => pickStory({ stories: [story], records: drafts }));
  const ready: WriteRequest[] = [];
  const missingKeys: string[] = [];
  for (const story of openStories) {
    const saved: StoryRecord | undefined = drafts[story.key];
    const record: StoryRecord = saved ?? { sections: [] };
    const { reading } = record;
    const problems = readingProblems({ reading, sources: story.sources });
    const isReady = reading !== undefined && problems.length === 0;
    if (isReady) {
      ready.push({ story, record, reading });
    } else {
      missingKeys.push(story.key);
      console.log(`Chuyện ${story.key}: ${problems.join(" ")}`);
    }
  }

  const chosen = ready.at(0) ?? null;

  return { chosen, missingKeys };
}

function resumeDraft({ plan, sections = [], isPolished }: Partial<Draft>): Draft {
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
    await saveDraft({ storyKey: story.key, draft: { ...counters, ...written, reading } });
  };

  current.step = WriterStep.Write;
  try {
    return await writeEpisode({ ai, story, source: reading.source, draft, save });
  } catch (error) {
    const lastError = error instanceof Error ? error.message : String(error);
    const hasProgress = progressOf(latest) > progressOf(draft);
    const blamed = ai.hasAnswered ? { failures: failures + 1, stalls } : { failures, stalls: stalls + 1 };
    const counters = hasProgress ? { failures: 0, stalls: 0 } : blamed;
    await saveDraft({ storyKey: story.key, draft: { ...latest, ...counters, reading, lastError } });
    if (isAbandoned(counters)) {
      await notify(`Chuyện thật "${story.key}" hỏng quá số lần, máy đã bỏ qua.`);
    }

    throw error;
  }
}

async function notifyOnce({ key, mark, message }: NoticeRequest): Promise<void> {
  const reported = await loadNotice(key);
  if (mark === reported) {
    return;
  }

  await notify(message);
  await saveNotice({ key, mark });
}

/** Chuyện thiếu nguồn được nhắn trước; dấu chỉ xoá khi không còn chuyện nào thiếu. */
async function reportShelf({ chosen, missingKeys }: Selection): Promise<void> {
  if (missingKeys.length > 0) {
    const mark = missingKeys.join(", ");
    await notifyOnce({ key: SHELF_NOTICE_KEY, mark, message: `${ShelfNotice.MissingSources} ${mark}.` });

    return;
  }

  if (chosen) {
    await dropNotice(SHELF_NOTICE_KEY);

    return;
  }

  await notifyOnce({ key: SHELF_NOTICE_KEY, mark: ShelfNotice.Exhausted, message: ShelfNotice.Exhausted });
}

async function produceEpisode(): Promise<void> {
  current.step = WriterStep.Pick;
  const drafts = await loadDrafts();
  const selection = surveyShelf(drafts);
  await reportShelf(selection);
  const { chosen } = selection;
  if (!chosen) {
    return;
  }

  current.step = WriterStep.Prompts;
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
    await dropNotice(BLOCK_NOTICE_KEY);

    return;
  }

  const summary = stuck.map(({ id, status }) => `${id} (${status})`).join(", ");
  const mark = stuck.map(({ id, status, updatedAt }) => `${id}:${status}:${updatedAt.toISOString()}`).join(", ");
  const message = `Máy viết chuyện có thật đang nghỉ vì đủ tập chờ, trong đó có tập kẹt: ${summary}. Để gỡ, hãy duyệt/đăng hoặc dựng lại các video này.`;
  await notifyOnce({ key: BLOCK_NOTICE_KEY, mark, message });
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
