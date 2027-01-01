import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { textProvider } from "@/lib/ai";
import { exitWhenUsageSettled } from "@/lib/ai/job-usage";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import type { RoutedJsonRequest, RoutedTextProvider, RoutedTextRequest } from "@/lib/ai/types";
import { notify } from "@/lib/notify";
import { DetectivePromptKey } from "@/lib/prompts/enums/DetectivePromptKey.enum";
import { absentPromptKeys, loadPromptPack, rejectedPromptKeys } from "@/lib/prompts/store";
import { loadSecrets } from "@/lib/secrets";
import { bookAfter, pickBook, type Book } from "./book-shelf";
import { fetchSource } from "./source-text";
import { writeEpisode, type StoredDraft, type WriterDraft, type WrittenEpisode } from "./write-script";
import { isChannelOn, loadDrafts, saveDraft, storeEpisode, strandedVideos, writerBlock } from "./writer-desk";

const run = promisify(execFile);
const BUILDER_WORKFLOW = "detective.yml";
const DEFAULT_BRANCH = "main";
const WRITER_PROMPTS = [DetectivePromptKey.System, DetectivePromptKey.Plan, DetectivePromptKey.Write, DetectivePromptKey.ScriptReview, DetectivePromptKey.FinalReview];

async function startBuild(videoId: number): Promise<void> {
  const branch = process.env.GITHUB_REF_NAME ?? DEFAULT_BRANCH;
  await run("gh", ["workflow", "run", BUILDER_WORKFLOW, "--ref", branch, "-f", `video_id=${videoId}`]);
  console.log(`Đã gọi máy dựng cho video ${videoId}`);
}

/** Ghi lại AI có trả lời lời gọi gần nhất không, để không đổ lỗi cho cuốn sách khi AI hoặc mạng hỏng. */
class WatchedProvider implements RoutedTextProvider {
  /** Lời gọi gần nhất đã có câu trả lời. */
  hasAnswered = false;

  constructor(private readonly provider: RoutedTextProvider) {}

  get name() {
    return this.provider.name;
  }

  generateText(request: RoutedTextRequest): Promise<string> {
    return this.provider.generateText(request);
  }

  async generateJson<T>(request: RoutedJsonRequest<T>): Promise<T> {
    this.hasAnswered = false;
    const answer = await this.provider.generateJson(request);

    this.hasAnswered = true;

    return answer;
  }
}

/** Số phần đã xong, để biết một lượt có tiến thêm không. */
function progressOf({ plan, sections, isPolished }: WriterDraft): number {
  const planned = plan ? 1 : 0;
  const polished = isPolished ? 1 : 0;

  return planned + sections.length + polished;
}

async function write(book: Book, drafts: Record<string, StoredDraft>): Promise<WrittenEpisode> {
  const { failures = 0, stalls = 0, plan, sections = [], isPolished } = drafts[book.key] ?? {};
  const provider = textProvider();
  const ai = new WatchedProvider(provider);
  const draft: WriterDraft = { plan, sections, isPolished };
  const nextBook = bookAfter(book, drafts);
  let latest = draft;
  const save = async (written: WriterDraft) => {
    latest = written;
    await saveDraft(book.key, { failures, stalls, ...written });
  };
  try {
    const source = await fetchSource(book.gutenbergId);

    return await writeEpisode({ ai, book, nextBook, source, draft, save });
  } catch (error) {
    const lastError = error instanceof Error ? error.message : String(error);
    const hasProgress = progressOf(latest) > progressOf(draft);
    const stuck = ai.hasAnswered ? { failures: failures + 1, stalls } : { failures, stalls: stalls + 1 };
    // Viết thêm được thì chưa bỏ sách; số phần có hạn nên không lặp mãi.
    const counters = hasProgress ? { failures, stalls: 0 } : stuck;
    await saveDraft(book.key, { ...latest, ...counters, lastError });
    const nextPick = pickBook({ ...drafts, [book.key]: counters });
    if (nextPick?.key !== book.key) {
      await notify(`Kênh Trinh Thám Nửa Đêm: hỏng nhiều lượt liền nên máy bỏ qua cuốn "${book.title}".`);
    }

    throw error;
  }
}

async function restartStranded(): Promise<void> {
  const stranded = await strandedVideos();
  for (const videoId of stranded) {
    await startBuild(videoId).catch(() => console.error(`Chưa gọi được máy dựng cho video ${videoId}, lượt sau gọi lại.`));
  }
}

/** Thiếu lời nhắc là lỗi cài đặt: dừng trước khi đụng tới cuốn nào. */
async function loadPrompts(): Promise<void> {
  await loadPromptPack();
  const faulty = [...absentPromptKeys(WRITER_PROMPTS), ...rejectedPromptKeys(WRITER_PROMPTS)];
  if (faulty.length > 0) {
    const names = faulty.join(", ");
    throw new Error(`Kho lời nhắc thiếu hoặc sai: ${names}`);
  }
}

async function produceEpisode(): Promise<void> {
  const drafts = await loadDrafts();
  const book = pickBook(drafts);
  if (!book) {
    await notify("Kênh Trinh Thám Nửa Đêm đã kể hết sách trong danh sách, cần thêm sách mới.");

    return;
  }

  await loadSecrets(true);
  await loadPrompts();
  const episode = await write(book, drafts);
  // Viết mất cả tiếng: chủ kênh có thể vừa bấm tạm dừng, khi đó giữ bản viết cho lượt sau.
  const lateBlock = await writerBlock();
  if (lateBlock) {
    console.log(`Viết xong nhưng chưa dựng: ${lateBlock}`);

    return;
  }

  const videoId = await storeEpisode({ ...episode, book });
  await startBuild(videoId);
}

/**
 * Một lượt của lịch: gọi lại video bị bỏ quên, rồi viết một tập mới nếu kho còn chỗ.
 * Log Actions công khai nên chỉ in mã và số đếm, không in chữ kịch bản.
 */
export async function runWriter(): Promise<void> {
  const isPaused = await studioAiPaused();
  const isOn = await isChannelOn();
  if (isPaused || !isOn) {
    console.log("Nghỉ: kênh hoặc AI của Studio đang tạm dừng.");

    return;
  }

  await restartStranded();
  const block = await writerBlock();
  if (block) {
    console.log(`Nghỉ viết: ${block}`);

    return;
  }

  await produceEpisode();
}

const [, entryFile = ""] = process.argv;
if (entryFile.replaceAll("\\", "/").endsWith("/writer/run.ts")) {
  runWriter().then(
    () => exitWhenUsageSettled(0),
    async () => {
      console.error("Lượt viết hỏng, phần đã viết được giữ cho lượt sau.");
      await notify("Kênh Trinh Thám Nửa Đêm: lượt tự viết bị hỏng, máy sẽ tự thử lại ở lượt sau.").catch(() => false);
      await exitWhenUsageSettled(1);
    },
  );
}
