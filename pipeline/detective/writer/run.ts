import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { textProvider } from "@/lib/ai";
import { exitWhenUsageSettled } from "@/lib/ai/job-usage";
import { studioAiPaused } from "@/lib/ai/studio-pause";
import type { RoutedJsonRequest, RoutedTextProvider, RoutedTextRequest } from "@/lib/ai/types";
import { notify } from "@/lib/notify";
import { loadPromptPack } from "@/lib/prompts/store";
import { loadSecrets } from "@/lib/secrets";
import { bookAfter, pickBook, type Book } from "./book-shelf";
import { fetchSource } from "./source-text";
import { writeEpisode, type StoredDraft, type WriterDraft, type WrittenEpisode } from "./write-script";
import { loadDrafts, saveDraft, storeEpisode, strandedVideos, writerBlock } from "./writer-desk";

const run = promisify(execFile);
const BUILDER_WORKFLOW = "detective.yml";
const DEFAULT_BRANCH = "main";

async function startBuild(videoId: number): Promise<void> {
  const branch = process.env.GITHUB_REF_NAME ?? DEFAULT_BRANCH;
  await run("gh", ["workflow", "run", BUILDER_WORKFLOW, "--ref", branch, "-f", `video_id=${videoId}`]);
  console.log(`Đã gọi máy dựng cho video ${videoId}`);
}

/** Ghi lại việc AI ngừng trả lời, để không đổ lỗi cho cuốn sách. */
class WatchedProvider implements RoutedTextProvider {
  /** AI chưa trả lời lời gọi gần nhất. */
  isDown = false;

  constructor(private readonly provider: RoutedTextProvider) {}

  get name() {
    return this.provider.name;
  }

  generateText(request: RoutedTextRequest): Promise<string> {
    return this.provider.generateText(request);
  }

  async generateJson<T>(request: RoutedJsonRequest<T>): Promise<T> {
    this.isDown = true;
    const answer = await this.provider.generateJson(request);

    this.isDown = false;

    return answer;
  }
}

async function write(book: Book, drafts: Record<string, StoredDraft>): Promise<WrittenEpisode> {
  const { failures = 0, plan, sections = [] } = drafts[book.key] ?? {};
  const provider = textProvider();
  const ai = new WatchedProvider(provider);
  let latest: WriterDraft = { plan, sections };
  const save = async (draft: WriterDraft) => {
    latest = draft;
    await saveDraft(book.key, { failures, ...draft });
  };
  const source = await fetchSource(book.gutenbergId);
  const nextBook = bookAfter(book, drafts);
  try {
    return await writeEpisode({ ai, book, nextBook, source, draft: latest, save });
  } catch (error) {
    if (!ai.isDown) {
      await saveDraft(book.key, { ...latest, failures: failures + 1 });
    }

    throw error;
  }
}

async function restartStranded(): Promise<void> {
  const stranded = await strandedVideos();
  for (const videoId of stranded) {
    await startBuild(videoId);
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
  await loadPromptPack();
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
  if (isPaused) {
    console.log("Nghỉ: AI của Studio đang tạm ngưng.");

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
