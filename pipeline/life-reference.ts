import { execFile } from "node:child_process";
import { eq, and, like, or, sql } from "drizzle-orm";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { textProvider } from "@/lib/ai";
import { loadSecrets } from "@/lib/secrets";
import { YT_KEY } from "@/lib/youtube";
import { copiesReferenceTranscript, LIFE_REFERENCE_CHANNEL_LIMIT, LIFE_REFERENCE_KEY, LIFE_REFERENCE_MIN_SAMPLE, lifeReferenceAnalysisSchema, lifeReferenceSchema, lifeReferenceVideoBaseSchema, parseLifeReferenceArg, parseTimedVtt, selectCaptionCandidates, selectLifeReferenceVideos, type LifeReferenceCandidate, type LifeReferenceVideo } from "@/lib/story/life-reference";
import { LIFE_META_PLAYBOOK_KEY } from "@/lib/story/life-meta-playbook";
import { analyzeRivalMetadata, rivalDetailFields } from "./life-reference-metadata";
import { buildLifeReferenceLesson } from "@/lib/story/life-reference-lesson";
import { CrewRecorder, runUrl } from "./crew";
import { PipelinePromptKey } from "@/lib/prompts/enums/PipelinePromptKey.enum";
import { loadPromptPack, promptText } from "@/lib/prompts/store";

const execute = promisify(execFile);
import { LIFE_ELDER_SEARCH_KEYWORDS } from "@/lib/story/constants/life-elder.constant";

/** Search includes the elder niche alongside the legacy discovery terms. */
export const SEARCH_KEYWORDS = [...LIFE_ELDER_SEARCH_KEYWORDS, "truyện audio chuyện đời", "đọc truyện đêm khuya", "kể chuyện đời", "truyện ngắn audio", "chuyện đời có thật audio"];
const CANDIDATE_MULTIPLIER = 3;
const formatSchema = z.object({ format: z.enum(["narration", "multi_role", "uncertain"]), isLifeStory: z.boolean() });
const COMMAND_TIMEOUT_MS = 180_000;
const SECONDS_PER_MINUTE = 60;
/** Giới hạn video đối thủ trong một lần thu. */
const MAX_FETCH_COUNT = 30;
/** Các trường yt-dlp phải đọc từ trang video. */
export const DETAIL_TEMPLATE = "%(.{id,title,channel,channel_id,duration,view_count,language,upload_date,description,tags,thumbnail,channel_follower_count})j";
/** Chờ tối thiểu giữa hai lần tải (ms). */
export const MIN_DOWNLOAD_DELAY_MS = 2000;
/** Chờ tối đa giữa hai lần tải (ms). */
export const MAX_DOWNLOAD_DELAY_MS = 5000;
const RAW_KEY = "life_reference_raw_v1";
/** Một video tham khảo thô: metadata kèm phụ đề đầy đủ. */
const rawVideoSchema = lifeReferenceVideoBaseSchema.extend({
  ...rivalDetailFields.partial().shape, transcript: z.string().min(1).optional(),
}).refine(row => {
  const observed = Object.keys(rivalDetailFields.shape).some(field => Object.hasOwn(row, field));
  if (observed) {
    return rivalDetailFields.safeParse(row).success;
  }

  return Boolean(row.transcript);
}, "Lô cũ cần phụ đề; lô mới cần đủ metadata gốc.");
type RawVideo = z.infer<typeof rawVideoSchema>;

/** Một kết quả tìm kiếm phẳng của yt-dlp. */
export const searchEntrySchema = z.object({
  id: lifeReferenceVideoBaseSchema.shape.id, title: z.string(), channel: z.string().min(1),
  channel_id: z.string().min(1), duration: z.number().positive(), view_count: z.number().nonnegative(),
  language: z.string().nullish(),
});

/** Bản ghi yt-dlp đầy đủ khi mở trang video. */
export const detailSchema = searchEntrySchema.extend({
  description: z.string(), tags: z.array(z.string()).nullish(), thumbnail: z.url(),
  channel_follower_count: z.number().nonnegative().nullish(), upload_date: z.string().regex(/^\d{8}$/),
});
/** yt-dlp trong PATH hoặc chạy qua Python của uvx. */
type YtDlpCommand = {
  /** Chương trình thực thi trên máy thu. */
  binary: string;
  /** Tham số môi trường đứng trước lệnh yt-dlp. */
  prefix: string[];
};

/** Dừng cả lô khi YouTube giới hạn truy cập. */
export class YoutubeBotCheckError extends Error {}

/** Thông điệp của lỗi bất kỳ. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** yt-dlp sometimes reports a rejected subtitle request as a warning with exit code zero. */
async function runReferenceYtDlp(command: YtDlpCommand, args: string[]): Promise<string> {
  let stdout: string;
  let stderr: string;
  let failed = false;
  try {
    ({ stdout, stderr } = await execute(command.binary, [...command.prefix, "--ignore-config", ...args], { timeout: COMMAND_TIMEOUT_MS, maxBuffer: 10_000_000 }));
  } catch (error) {
    failed = true;
    stdout = "";
    stderr = error && typeof error === "object" && "stderr" in error ? String(error.stderr) : errorMessage(error);
  }
  if (/\b429\b|sign in to confirm (?:that )?you(?:['’]re| are) not a bot/i.test(stderr)) {
    throw new YoutubeBotCheckError("Pha fetch: YouTube chặn yêu cầu (429/bot-check), dừng cả lô.");
  }
  if (failed) throw new Error("Pha fetch: yt-dlp không hoàn thành yêu cầu.");
  return stdout;
}

/** Dữ liệu video dùng để đối chiếu VTT đã tải. */
type CaptionSource = {
  /** Thư mục chứa VTT của đúng một video. */
  directory: string;
  /** Bản ghi đã đối chiếu danh tính và thời lượng. */
  original: RawVideo;
};

/** Chạy yt-dlp để tìm video, đọc metadata và phụ đề tiếng Việt. */
export class ReferenceTranscriptReader {
  private command: YtDlpCommand = { binary: "yt-dlp", prefix: [] };

  async prepare(): Promise<void> {
    try {
      await execute(this.command.binary, ["--version"], { timeout: COMMAND_TIMEOUT_MS });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }

      this.command = { binary: "uvx", prefix: ["--python", "3.12", "yt-dlp"] };
      await execute(this.command.binary, [...this.command.prefix, "--version"], { timeout: COMMAND_TIMEOUT_MS });
    }
  }

  /** Chạy yt-dlp với cấu hình đã chọn ở `prepare` và trả stdout. */
  async run(args: string[]): Promise<string> {
    return runReferenceYtDlp(this.command, args);
  }

  async search(keyword: string, count: number): Promise<LifeReferenceCandidate[]> {
    const stdout = await runReferenceYtDlp(this.command, ["--flat-playlist", "--dump-json", `ytsearch${count}:${keyword}`]);
    return stdout.trim().split(/\r?\n/).filter(Boolean).flatMap(line => {
      const parsed = searchEntrySchema.safeParse(JSON.parse(line));
      if (!parsed.success) return [];
      const video = parsed.data;
      return [{ id: video.id, title: video.title, channel: video.channel, channelId: video.channel_id,
        views: video.view_count, durationSeconds: video.duration, language: video.language ?? "unknown" }];
    });
  }

  /** Đọc metadata gốc và giữ phụ đề khi thời gian cùng ngôn ngữ hợp lệ. */
  async read(video: LifeReferenceCandidate): Promise<RawVideo> {
    const directory = await mkdtemp(path.join(tmpdir(), "life-reference-"));
    try {
      const cookies = process.env.YTDLP_COOKIES_FILE;
      const cookieArgs = cookies ? ["--cookies", cookies] : [];
      const subtitlePath = path.join(directory, "reference.%(ext)s");
      const json = await runReferenceYtDlp(this.command, [...cookieArgs, "--skip-download", "--no-simulate",
        "--print", DETAIL_TEMPLATE, "--write-subs", "--write-auto-subs", "--sub-langs", "vi", "--sub-format", "vtt",
        "--no-playlist", "--socket-timeout", "30", "--retries", "0", "-o", subtitlePath,
        `https://www.youtube.com/watch?v=${video.id}`]);
      const source = detailSchema.parse(JSON.parse(json));
      if (source.id !== video.id || source.channel_id !== video.channelId) {
        throw new Error("ID video hoặc kênh khác với kết quả tìm kiếm.");
      }

      const original = {
        id: source.id, title: source.title, channel: source.channel, channelId: source.channel_id,
        views: source.view_count, durationSeconds: source.duration, description: source.description, tags: source.tags ?? [],
        language: source.language ?? "unknown", thumbnailUrl: source.thumbnail, subscribers: source.channel_follower_count ?? null,
        uploadedOn: source.upload_date.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"), observedAt: new Date().toISOString(),
      };
      const eligible = selectLifeReferenceVideos({ candidates: [original], ownChannelIds: [], count: 1 });
      if (!eligible.length) {
        throw new Error("Metadata gốc không còn phù hợp với ngách.");
      }

      const transcript = await this.vietnameseTranscript({ directory, original });

      return { ...original, transcript };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
  /** Mất hoặc hỏng phụ đề vẫn để lại metadata đã xác thực. */
  private async vietnameseTranscript({ directory, original }: CaptionSource): Promise<string | undefined> {
    const file = (await readdir(directory)).find(name => name.endsWith(".vi.vtt"));
    if (!file) {
      console.warn(`Pha fetch ${original.id}: không có phụ đề vi.`);
      return undefined;
    }
    const cues = parseTimedVtt(await readFile(path.join(directory, file), "utf8"));
    const outsideVideo = cues.some(cue => cue.endSeconds > original.durationSeconds);
    const vietnamese = cues.some(cue => /[ăâđêôơư]/iu.test(cue.text));
    if (outsideVideo || !vietnamese) {
      console.warn(`Pha fetch ${original.id}: parse VTT không có phụ đề hợp lệ.`);
      return undefined;
    }
    const transcript = cues.map(cue => `[${(cue.startSeconds / SECONDS_PER_MINUTE).toFixed(2)}–${(cue.endSeconds / SECONDS_PER_MINUTE).toFixed(2)} phút] ${cue.text}`).join("\n");

    return transcript;
  }

}

async function fetchLifeReferences(count: number): Promise<void> {
  const pendingMessage = "Đã có lô chờ. Chạy lifereference:analyze trước khi fetch tiếp.";
  const pending = await db().select({ key: appSettings.key }).from(appSettings).where(eq(appSettings.key, RAW_KEY));
  if (pending.length) throw new Error(pendingMessage);
  const rows = await db().select({ channelId: sql<string | null>`${appSettings.value}->>'channelId'` })
    .from(appSettings).where(or(eq(appSettings.key, YT_KEY), like(appSettings.key, `${YT_KEY}:%`)));
  const configured = (process.env.LIFE_REFERENCE_CHANNEL_IDS ?? "").split(/[\s,]+/).filter(Boolean);
  const ownChannelIds = [...configured, ...rows.flatMap(row => row.channelId || [])];
  if (!ownChannelIds.length || (rows.some(row => !row.channelId) && !configured.length)) {
    throw new Error("Pha fetch thiếu ID kênh của mình. Đặt LIFE_REFERENCE_CHANNEL_IDS (nhiều ID cách nhau bằng dấu phẩy).");
  }
  const reader = new ReferenceTranscriptReader();
  await reader.prepare();
  const candidates: LifeReferenceCandidate[] = [];
  const candidateLimit = Math.min(count * CANDIDATE_MULTIPLIER, MAX_FETCH_COUNT);
  const baseCount = Math.floor(MAX_FETCH_COUNT / SEARCH_KEYWORDS.length);
  const remainder = MAX_FETCH_COUNT % SEARCH_KEYWORDS.length;
  const searches = [];
  for (const [index, keyword] of SEARCH_KEYWORDS.entries()) {
    const limit = baseCount + Number(index < remainder);
    if (limit > 0) searches.push(await reader.search(keyword, limit));
  }
  const longestQuery = Math.max(...searches.map(search => search.length));
  for (let index = 0; index < longestQuery; index++) {
    const round = searches.flatMap(search => search[index] ?? []);
    candidates.push(...round);
  }
  const selected = selectCaptionCandidates({ candidates, ownChannelIds, count: candidateLimit });
  const batch: RawVideo[] = [];
  const captionedByChannel = new Map<string, number>();
  for (const [index, video] of selected.entries()) {
    if (batch.filter(row => row.transcript).length >= count) break;
    const channelCount = captionedByChannel.get(video.channelId) ?? 0;
    if (channelCount >= LIFE_REFERENCE_CHANNEL_LIMIT) continue;
    if (index > 0) await sleep(MIN_DOWNLOAD_DELAY_MS + Math.floor(Math.random() * (MAX_DOWNLOAD_DELAY_MS - MIN_DOWNLOAD_DELAY_MS + 1)));
    try {
      const row = await reader.read(video);
      const measured = rawVideoSchema.parse(row);
      batch.push(measured);
      if (row.transcript) {
        captionedByChannel.set(video.channelId, channelCount + 1);
      }
    } catch (error) {
      if (error instanceof YoutubeBotCheckError) throw error;

      console.warn(`Pha fetch bỏ qua ${video.id}: ${errorMessage(error)}.`);
    }
  }
  if (!batch.length) throw new Error("Pha fetch có 0 video có metadata hợp lệ. Giữ nguyên bản học cũ.");
  const stored = await db().insert(appSettings).values({ key: RAW_KEY, value: batch }).onConflictDoNothing()
    .returning({ key: appSettings.key }).catch(() => { throw new Error("Pha fetch không lưu được phụ đề vào DB."); });
  if (!stored.length) throw new Error(pendingMessage);
  console.log(`Pha fetch đã lưu ${batch.length} video để phân tích.`);
}

/** Kết quả phân tích cấu trúc gắn đúng phiên bản lô nguồn. */
interface StructuralLesson {
  /** Phiên bản MVCC đọc trước khi phân tích. */
  batchVersion: string;
  /** Bài học cấu trúc khi có đủ phụ đề. */
  lesson: string;
  /** Video đã xác nhận định dạng truyện kể. */
  videos: LifeReferenceVideo[];
}

/** Kết quả cần lưu cùng trạng thái lô nguồn. */
interface ReferenceLessons extends StructuralLesson {
  /** Giữ lô đang đọc để thử lại phần metadata sau lỗi CDN hoặc model. */
  keepPending?: boolean;
  /** Bài học metadata khi có đủ đối thủ phù hợp. */
  playbook: Awaited<ReturnType<typeof analyzeRivalMetadata>>;
}

/** Chỉ thay các bài học đủ dữ liệu và giữ nguyên lô nếu giao dịch thất bại. */
async function saveReferenceLessons({ batchVersion, keepPending, playbook, lesson, videos }: ReferenceLessons) {
  await withReservedTransaction(async tx => {
    const sameBatch = and(eq(appSettings.key, RAW_KEY), sql`xmin::text = ${batchVersion}`);
    const keys = { key: appSettings.key };
    const currentBatch = keepPending
      ? await tx.select(keys).from(appSettings).where(sameBatch).for("update")
      : await tx.delete(appSettings).where(sameBatch).returning(keys);
    if (!currentBatch.length) {
      throw new Error("Lô phụ đề đã thay đổi trong khi phân tích.");
    }

    if (playbook) {
      await tx.insert(appSettings).values({ key: LIFE_META_PLAYBOOK_KEY, value: playbook }).onConflictDoUpdate({
        target: appSettings.key, set: { value: playbook, updatedAt: new Date() },
      });
    }
    if (!lesson) {
      return;
    }

    const reference = lifeReferenceSchema().parse({ version: 2, scannedAt: new Date().toISOString(), lesson, videos });
    await tx.insert(appSettings).values({ key: LIFE_REFERENCE_KEY, value: reference }).onConflictDoUpdate({ target: appSettings.key, set: { value: reference, updatedAt: new Date() } });
  });
}

/** Kết quả phân tích cấu trúc và các nguồn còn đủ điều kiện học metadata. */
interface MeasuredReferenceLessons extends StructuralLesson {
  /** Metadata gốc của các video chưa bị loại do sai ngách. */
  rivals: RawVideo[];
}

/** Giữ riêng bài học cấu trúc đã hoàn thành khi pha phân tích metadata cần chạy lại. */
async function publishReferenceLessons({ batchVersion, rivals, lesson, videos }: MeasuredReferenceLessons) {
  const playbook = await analyzeRivalMetadata(rivals).catch(async (error: unknown) => {
    if (lesson) {
      await saveReferenceLessons({ batchVersion, lesson, videos, playbook: null, keepPending: true });
    }
    console.warn("Phân tích metadata lỗi. Giữ nguyên bản học metadata và lô đối thủ để thử lại.");
    throw error;
  });
  await saveReferenceLessons({ batchVersion, playbook, lesson, videos });

  return playbook;
}

async function analyzeLifeReferences(): Promise<void> {
  const [raw] = await db().select({ value: appSettings.value, version: sql<string>`xmin::text` })
    .from(appSettings).where(eq(appSettings.key, RAW_KEY));
  if (!raw) throw new Error("Pha analyze chưa có dữ liệu raw. Chạy pnpm lifereference:fetch trên máy local trước.");
  const batch = z.array(rawVideoSchema).nonempty().safeParse(raw.value);
  if (!batch.success) throw new Error("Pha analyze gặp lô phụ đề sai định dạng.");
  if (!process.env.SECRETS_KEY) throw new Error("Pha analyze thiếu SECRETS_KEY. Chạy lifereference:analyze trên Actions.");
  await loadSecrets(true);
  await loadPromptPack();
  const ai = textProvider();
  const recorder = new CrewRecorder();
  const videos: LifeReferenceVideo[] = [];
  // Pending batches from older fetchers may contain films or more than two videos per channel.
  const captioned = batch.data.filter(row => row.transcript);
  const eligible = selectLifeReferenceVideos({
    candidates: captioned,
    ownChannelIds: [],
    count: batch.data.length,
  });
  let failures = 0;
  const rejected = new Set<string>();
  for (const { transcript, ...metadata } of eligible) {
    if (!transcript) {
      continue;
    }
    const job = await recorder.start("story-architect", { runUrl: runUrl() });
    let stage = "xác nhận định dạng";
    try {
      const request = {
        sensitivePrompt: true, job: "reference-analyst", tier: "quality", temperature: 0.2,
        system: promptText(PipelinePromptKey.MetaReferenceSystem),
      } as const;
      const source = `<phu_de>\n${transcript}\n</phu_de>`;
      const format = await ai.generateJson({ ...request, schema: formatSchema, maxOutputTokens: 250,
        prompt: promptText(PipelinePromptKey.MetaReferenceFormatUser, { source }),
      });
      if (format.format !== "narration" || !format.isLifeStory) {
        rejected.add(metadata.id);
        await job.skip(`Tham khảo ${metadata.id}: chưa xác nhận được truyện đời một người kể.`);
        continue;
      }
      stage = "AI phân tích";
      const analysis = await ai.generateJson({ ...request, schema: lifeReferenceAnalysisSchema(), maxOutputTokens: 1200,
        prompt: promptText(PipelinePromptKey.MetaReferenceAnalysisUser, { minutes: String(metadata.durationSeconds / SECONDS_PER_MINUTE), source }),
      });
      stage = "validate phân tích";
      const video = { ...metadata, analysis };
      if (video.analysis.escalationMinutes.some((minute) => minute > video.durationSeconds / SECONDS_PER_MINUTE) || (video.analysis.mainConflictMinute ?? 0) > video.durationSeconds / SECONDS_PER_MINUTE) throw new Error("Mốc phân tích vượt thời lượng video gốc.");
      if (copiesReferenceTranscript({ derived: JSON.stringify(video.analysis), sourceText: transcript.replace(/^\[[\d.–]+ phút\] /gm, "") })) throw new Error("Phân tích chép lời phụ đề gốc.");
      stage = "lưu kết quả";
      await job.done({ summary: `Tham khảo ${video.id}: ${video.analysis.themeGroup}, ${video.analysis.escalationMinutes.length} nhịp leo thang`, output: video, model: ai.lastModel });
      videos.push(video);
    } catch (error) {
      failures++;
      const detail = stage === "validate phân tích" ? errorMessage(error) : "không hoàn thành";
      const failure = new Error(`Tham khảo ${metadata.id} (${stage}): ${detail}`);
      console.warn(failure.message);
      await job.fail(failure, { reason: failure.message });
    }
  }
  const lesson = buildLifeReferenceLesson(videos.map(video => video.analysis));
  const insufficientSample = `Pha analyze có ${videos.length} video hợp lệ, cần ít nhất ${LIFE_REFERENCE_MIN_SAMPLE}. Giữ nguyên bản học cũ.`;
  if (!lesson && failures > 0) throw new Error(`${insufficientSample} Giữ lô phụ đề để thử lại.`);

  const rivals = batch.data.filter(row => !rejected.has(row.id));
  const playbook = await publishReferenceLessons({ batchVersion: raw.version, rivals, lesson, videos });
  const structuralLessonIncomplete = !lesson && (videos.length > 0 || !playbook);

  if (playbook) {
    console.log(`Đã lưu bản học metadata từ ${playbook.examples.length} video vượt trội.`);
  }
  if (structuralLessonIncomplete) {
    throw new Error(insufficientSample);
  }

  if (lesson) {
    console.log(`Pha analyze đã lưu bài học cấu trúc từ ${videos.length} video và xóa lô phụ đề.`);
  }
}

/** Dispatches local collection, Actions analysis or the original combined command. */
export async function collectLifeReferences(arg: string): Promise<void> {
  const fetchOnly = arg === "lifereference:fetch" || arg.startsWith("lifereference:fetch:");
  const analyzeOnly = arg === "lifereference:analyze";
  if (!process.env.DB_URL && !process.env.DATABASE_URL) throw new Error(`Pha ${analyzeOnly ? "analyze" : "fetch"} thiếu DB_URL.`);
  if (analyzeOnly) return analyzeLifeReferences();
  const count = parseLifeReferenceArg(fetchOnly ? arg.replace(":fetch", "") : arg);
  await fetchLifeReferences(count);
  if (!fetchOnly) await analyzeLifeReferences();
}
