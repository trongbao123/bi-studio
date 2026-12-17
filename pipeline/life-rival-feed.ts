import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { RIVAL_CHANNEL_LISTING_COUNT, RIVAL_MIN_MEASURED, RIVAL_SAMPLE_LABELS, RIVAL_SAMPLES_DB_KEY, RIVAL_SEARCH_COUNT, RIVAL_SECONDS_PER_MINUTE, RIVAL_SEED_FILE_DEFAULT, RIVAL_SEED_FILE_ENV, RIVAL_SHORTLIST_COUNT, RIVAL_TOP_COUNT } from "@/lib/story/constants/life-rival.constant";
import { RIVAL_COMMENT_EXTRACTOR_ARGS, RIVAL_COMMENT_PRINT_TEMPLATE, RIVAL_COMMENT_REACTION_LABELS, RIVAL_COMMENTS_KEY } from "@/lib/story/constants/life-rival-comment.constant";
import { RivalCommentReaction } from "@/lib/story/enums/RivalCommentReaction.enum";
import { parseTimedVtt, type TimedReferenceCue } from "@/lib/story/life-reference";
import { parseRivalSeedChannels, parseRivalSeedVideos, rankRivalVideos, rivalChannelListingUrl, selectRivalShortlist, type RivalCandidate, type RivalChannel } from "@/lib/story/life-rival-candidates";
import { buildRivalCommentsDoc, parseRivalComments, type RivalCommentsDoc, type RivalTitledComments } from "@/lib/story/life-rival-comments";
import { countWords, measureRivalTranscript, type RivalMeasure } from "@/lib/story/life-rival-measure";
import { RIVAL_SAMPLE_ORDER } from "@/lib/story/life-rival-opening";
import { buildRivalSampleList, type RivalSampleSource } from "@/lib/story/life-rival-samples";
import { readRivalChannels, readRivalSamples, saveRivalChannels, saveRivalComments, saveRivalFeed, undoRivalSamples, type RivalMeasureDoc, type RivalVideoRecord } from "@/lib/story/life-rival-store";
import { detailSchema, DETAIL_TEMPLATE, errorMessage, MAX_DOWNLOAD_DELAY_MS, MIN_DOWNLOAD_DELAY_MS, ReferenceTranscriptReader, SEARCH_KEYWORDS, YoutubeBotCheckError } from "./life-reference";

/** Tuỳ chọn một lượt gom. */
export interface RivalFeedOptions {
  /** Chỉ in khác biệt, không ghi DB. */
  dryRun: boolean;
}

/** Video đã tải đủ metadata và phụ đề. */
interface FetchedRival {
  /** Metadata gốc từ yt-dlp. */
  detail: z.infer<typeof detailSchema>;
  /** Cue phụ đề đã khử lặp. */
  cues: TimedReferenceCue[];
}

/** Mục trong trang video của kênh (--flat-playlist). */
const channelEntrySchema = z.object({ id: z.string().min(1), title: z.string().optional(), duration: z.number().positive(), view_count: z.number().nonnegative() });

/** Phụ đề ưu tiên theo thứ tự: bản gốc rồi bản dịch tự động. */
const SUBTITLE_SUFFIXES = [".vi-orig.vtt", ".vi.vtt"] as const;

/** Bảng mã của file văn bản. */
const TEXT_ENCODING = "utf8";

/** Ngôn ngữ phụ đề yt-dlp tải. */
const SUBTITLE_LANGS = "vi-orig,vi";

/** Chữ có dấu tiếng Việt để nhận ra phụ đề đúng ngôn ngữ. */
const VIETNAMESE_LETTERS = /[ăâđêôơư]/iu;

/** Giây chờ ngẫu nhiên giữa hai lần gọi YouTube. */
function pause(): Promise<void> {
  const spread = MAX_DOWNLOAD_DELAY_MS - MIN_DOWNLOAD_DELAY_MS + 1;
  const delay = MIN_DOWNLOAD_DELAY_MS + Math.floor(Math.random() * spread);

  return sleep(delay);
}

/** Kênh đối thủ đọc từ file seed private (chỉ chạy local); lỗi đọc hoặc file rỗng thì dừng. */
async function seededChannels(): Promise<RivalChannel[]> {
  const text = await readSeedFile();
  if (text === null) {
    throw new Error(`Chưa có danh sách kênh đối thủ trong DB và không đọc được file seed (${RIVAL_SEED_FILE_ENV}).`);
  }

  const channels = parseRivalSeedChannels(text);
  if (!channels.length) {
    throw new Error("File seed không có kênh hợp lệ.");
  }

  return channels;
}

/** Đọc file seed private; không đọc được thì trả null để nơi gọi tự quyết định có dừng hay không. */
async function readSeedFile(): Promise<string | null> {
  const seedPath = process.env[RIVAL_SEED_FILE_ENV] ?? path.join(homedir(), RIVAL_SEED_FILE_DEFAULT);
  try {
    return await readFile(seedPath, TEXT_ENCODING);
  } catch (error) {
    console.warn(`Pha rivals không đọc được file seed (${RIVAL_SEED_FILE_ENV}): ${errorMessage(error)}.`);
    return null;
  }
}

/** Video khai báo ở file seed: luôn được xét dù kênh chưa nằm trong danh sách hay nằm ngoài cửa sổ quét. */
async function seededVideos(): Promise<RivalCandidate[]> {
  const text = await readSeedFile();

  return text === null ? [] : parseRivalSeedVideos(text);
}

/** Danh sách kênh đối thủ trong DB; chưa có thì khởi tạo từ file seed và lưu (trừ dry-run). */
async function loadChannels(dryRun: boolean): Promise<RivalChannel[]> {
  const stored = await readRivalChannels();
  if (stored?.length) {
    return stored;
  }

  const seeded = await seededChannels();
  if (!dryRun) {
    await saveRivalChannels(seeded);
  }

  return seeded;
}

/** Video phổ biến nhất ở trang video của một kênh đối thủ (metadata phẳng, không tải phụ đề). */
async function listChannel(reader: ReferenceTranscriptReader, channel: RivalChannel): Promise<RivalCandidate[]> {
  const url = rivalChannelListingUrl(channel.channelId);
  const stdout = await reader.run(["--flat-playlist", "--dump-json", "--playlist-end", String(RIVAL_CHANNEL_LISTING_COUNT), url]);
  const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
  const candidates: RivalCandidate[] = [];
  for (const line of lines) {
    const entry = channelEntrySchema.safeParse(JSON.parse(line));
    if (entry.success) {
      candidates.push({ id: entry.data.id, title: entry.data.title, channelId: channel.channelId, views: entry.data.view_count, durationSeconds: entry.data.duration });
    }
  }

  return candidates;
}

/** Ứng viên từ trang các kênh đối thủ và từ khoá tìm kiếm ngách, có chờ giữa các lần gọi. */
async function gatherCandidates(reader: ReferenceTranscriptReader, channels: readonly RivalChannel[]): Promise<RivalCandidate[]> {
  const candidates: RivalCandidate[] = [];
  for (const channel of channels) {
    candidates.push(...await listChannel(reader, channel));
    await pause();
  }
  for (const keyword of SEARCH_KEYWORDS) {
    const found = await reader.search(keyword, RIVAL_SEARCH_COUNT);
    candidates.push(...found.map(video => ({ id: video.id, title: video.title, channelId: video.channelId, views: video.views, durationSeconds: video.durationSeconds })));
    await pause();
  }

  return candidates;
}

/** Cue phụ đề tiếng Việt trong thư mục tải (ưu tiên vi-orig); không có hoặc sai ngôn ngữ trả mảng rỗng. */
async function subtitleCues(directory: string): Promise<TimedReferenceCue[]> {
  const names = await readdir(directory);
  const suffix = SUBTITLE_SUFFIXES.find(candidate => names.some(name => name.endsWith(candidate)));
  const file = names.find(name => suffix !== undefined && name.endsWith(suffix));
  if (!file) {
    return [];
  }

  const cues = parseTimedVtt(await readFile(path.join(directory, file), TEXT_ENCODING));
  const isVietnamese = cues.some(cue => VIETNAMESE_LETTERS.test(cue.text));

  return isVietnamese ? cues : [];
}

/** Tải metadata và phụ đề trọn video; thiếu phụ đề thì ném lỗi. */
async function fetchRival(reader: ReferenceTranscriptReader, candidate: RivalCandidate): Promise<FetchedRival> {
  const directory = await mkdtemp(path.join(tmpdir(), "life-rival-"));
  try {
    const cookies = process.env.YTDLP_COOKIES_FILE;
    const cookieArgs = cookies ? ["--cookies", cookies] : [];
    const subtitleTemplate = path.join(directory, "rival.%(ext)s");
    const url = `https://www.youtube.com/watch?v=${candidate.id}`;
    const stdout = await reader.run([...cookieArgs, "--skip-download", "--no-simulate", "--print", DETAIL_TEMPLATE, "--write-subs", "--write-auto-subs",
      "--sub-langs", SUBTITLE_LANGS, "--sub-format", "vtt", "--no-playlist", "--socket-timeout", "30", "--retries", "0", "-o", subtitleTemplate, url]);
    const detail = detailSchema.parse(JSON.parse(stdout));
    const cues = await subtitleCues(directory);
    if (!cues.length) {
      throw new Error("không có phụ đề tiếng Việt");
    }

    return { detail, cues };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Tải lần lượt danh sách xem trước; lỗi từng video bị bỏ qua, bot-check dừng cả lô. */
async function fetchShortlist(reader: ReferenceTranscriptReader, shortlist: readonly RivalCandidate[]): Promise<FetchedRival[]> {
  const fetched: FetchedRival[] = [];
  for (const [index, candidate] of shortlist.entries()) {
    if (index > 0) {
      await pause();
    }
    try {
      fetched.push(await fetchRival(reader, candidate));
    } catch (error) {
      if (error instanceof YoutubeBotCheckError) {
        throw error;
      }

      console.warn(`Pha rivals bỏ qua video thứ ${index + 1}/${shortlist.length}: ${errorMessage(error)}.`);
    }
  }

  return fetched;
}

/** Bình luận nổi bật của một video (không tải video, không tải trả lời); video tắt bình luận trả mảng rỗng. */
async function fetchComments(reader: ReferenceTranscriptReader, record: RivalVideoRecord): Promise<RivalTitledComments> {
  const cookies = process.env.YTDLP_COOKIES_FILE;
  const cookieArgs = cookies ? ["--cookies", cookies] : [];
  const url = `https://www.youtube.com/watch?v=${record.id}`;
  const stdout = await reader.run([...cookieArgs, "--skip-download", "--write-comments", "--extractor-args", RIVAL_COMMENT_EXTRACTOR_ARGS,
    "--print", RIVAL_COMMENT_PRINT_TEMPLATE, "--no-playlist", "--socket-timeout", "30", "--retries", "0", url]);

  return { videoId: record.id, title: record.title, comments: parseRivalComments(stdout) };
}

/** Tải bình luận lần lượt cho các video đã đo, có chờ giữa các lần gọi; lỗi từng video bị bỏ qua, bot-check dừng phần còn lại nhưng giữ phần đã có. */
async function gatherComments(reader: ReferenceTranscriptReader, records: readonly RivalVideoRecord[]): Promise<RivalTitledComments[]> {
  const gathered: RivalTitledComments[] = [];
  for (const [index, record] of records.entries()) {
    if (index > 0) {
      await pause();
    }
    try {
      gathered.push(await fetchComments(reader, record));
    } catch (error) {
      console.warn(`Pha rivals bỏ qua bình luận video thứ ${index + 1}/${records.length}: ${errorMessage(error)}.`);
      if (error instanceof YoutubeBotCheckError) {
        break;
      }
    }
  }

  return gathered;
}

/** Các dòng tóm tắt thống kê bình luận (không in nội dung bình luận). */
function describeComments(doc: RivalCommentsDoc): string[] {
  const reactions = Object.values(RivalCommentReaction).map(reaction => `  ${RIVAL_COMMENT_REACTION_LABELS[reaction]}: ${doc.reactions[reaction]}/${doc.total}`);
  const phrases = doc.phrases.slice(0, 5).map(item => `${item.phrase} (${item.count})`).join("; ");

  const summary = `Bình luận: ${doc.total} từ ${doc.videoCount} video; cụm lặp nhiều: ${phrases || "chưa có"}`;
  const lines = [summary, ...reactions];

  return lines;
}

/** Đổi ngày yt-dlp YYYYMMDD sang YYYY-MM-DD. */
function uploadedOn(compact: string): string {
  return compact.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
}

/** Một dòng so sánh mẫu mới với mẫu đang nạp ở vị trí `index`. */
function describeSample(kind: string, index: number, list: readonly string[], previous: readonly string[] | null): string {
  const before = previous?.[index];
  const state = before === list[index] ? "giữ nguyên" : "đổi";
  const beforeWords = before === undefined ? "chưa có" : `${countWords(before)} từ`;
  const line = `  ${RIVAL_SAMPLE_LABELS[kind]}: ${countWords(list[index])} từ (trước: ${beforeWords}) — ${state}`;

  return line;
}

/** Các dòng so sánh số từ mỗi mẫu mới với mẫu đang nạp (không in nội dung đối thủ). */
function describeDiff(list: readonly string[], previous: readonly string[] | null): string[] {
  const lines = RIVAL_SAMPLE_ORDER.map((kind, index) => describeSample(kind, index, list, previous));

  return lines;
}

/** Video đã đo cùng số đo, trước khi chọn mẫu. */
interface MeasuredRival {
  /** Video đã tải. */
  item: FetchedRival;
  /** Số đo từ phụ đề. */
  measure: RivalMeasure;
}

/** Đo phụ đề của một video đã tải. */
function measureOne(item: FetchedRival): MeasuredRival {
  const measure = measureRivalTranscript({ cues: item.cues, durationSeconds: item.detail.duration });

  return { item, measure };
}

/** Các loại mẫu lấy từ video này, theo `sourceIds` của danh sách mẫu. */
function usedKinds(video: MeasuredRival, sourceIds: readonly (string | null)[]): string[] {
  const videoId = video.item.detail.id;
  const kinds = RIVAL_SAMPLE_ORDER.filter((_kind, index) => sourceIds[index] === videoId);

  return kinds;
}

/** Bản ghi lưu DB của một video đã đo; `usedFor` là các loại mẫu lấy từ video này. */
function toRecord({ item, measure }: MeasuredRival, usedFor: string[]): RivalVideoRecord {
  const { detail } = item;
  const minutes = Math.round(detail.duration / RIVAL_SECONDS_PER_MINUTE);

  return { id: detail.id, channelId: detail.channel_id, channel: detail.channel, title: detail.title, views: detail.view_count, minutes, uploadedOn: uploadedOn(detail.upload_date), ...measure, usedFor };
}

/** Nguồn chọn mẫu của một video đã đo. */
function toSource({ item, measure }: MeasuredRival): RivalSampleSource {
  const { detail, cues } = item;

  return { id: detail.id, views: detail.view_count, openingStyle: measure.openingStyle, durationSeconds: detail.duration, cues };
}

/** Gom video đối thủ view cao, đo phụ đề, chọn mẫu và nạp vào `prompt:life.rival_samples`; `--dry-run` chỉ in khác biệt. */
export async function runRivalFeed({ dryRun }: RivalFeedOptions): Promise<void> {
  if (!process.env.DB_URL && !process.env.DATABASE_URL) {
    throw new Error("Pha rivals thiếu DB_URL.");
  }

  const channels = await loadChannels(dryRun);
  const reader = new ReferenceTranscriptReader();
  await reader.prepare();
  const ownChannelIds = (process.env.LIFE_REFERENCE_CHANNEL_IDS ?? "").split(/[\s,]+/).filter(Boolean);
  const gathered = await gatherCandidates(reader, channels);
  const pinned = await seededVideos();
  const rivalChannelIds = channels.map(channel => channel.channelId);
  const shortlist = selectRivalShortlist({ candidates: gathered, ownChannelIds, limit: RIVAL_SHORTLIST_COUNT, pinned, rivalChannelIds });
  console.log(`Pha rivals: ${channels.length} kênh, ${gathered.length} ứng viên, ${pinned.length} video seed, ${shortlist.length} video được tải phụ đề.`);
  const fetched = await fetchShortlist(reader, shortlist);
  const rankable = fetched.map(item => ({ item, id: item.detail.id, views: item.detail.view_count, uploadedOn: uploadedOn(item.detail.upload_date) }));
  const top = rankRivalVideos({ videos: rankable, now: new Date(), count: RIVAL_TOP_COUNT });
  if (top.length < RIVAL_MIN_MEASURED) {
    throw new Error(`Pha rivals chỉ có ${top.length} video có phụ đề, cần ít nhất ${RIVAL_MIN_MEASURED}. Giữ nguyên mẫu cũ.`);
  }

  const measured: MeasuredRival[] = top.map(({ item }) => measureOne(item));
  const sources = measured.map(toSource);
  const previous = await readRivalSamples();
  const { list, sourceIds } = buildRivalSampleList({ sources, previous });
  const records = measured.map(video => toRecord(video, usedKinds(video, sourceIds)));
  const measure: RivalMeasureDoc = { gatheredAt: new Date().toISOString(), videos: records };

  console.log(`Pha rivals đo ${records.length} video; khoá ${RIVAL_SAMPLES_DB_KEY}:`);
  console.log(describeDiff(list, previous).join("\n"));
  const commentsDoc = buildRivalCommentsDoc(await gatherComments(reader, records), measure.gatheredAt);
  console.log(describeComments(commentsDoc).join("\n"));
  if (dryRun) {
    console.log("--dry-run: không ghi DB.");
    return;
  }

  await saveRivalFeed({ measure, samples: list });
  console.log("Pha rivals đã ghi mẫu mới và số đo (bản cũ lưu để hoàn tác).");
  if (commentsDoc.total > 0) {
    await saveRivalComments(commentsDoc);
    console.log(`Pha rivals đã ghi ${commentsDoc.total} bình luận khoá ${RIVAL_COMMENTS_KEY}.`);
  }
}

/** Hoàn tác mẫu về bản trước trong lịch sử. */
export async function runRivalUndo(): Promise<void> {
  if (!process.env.DB_URL && !process.env.DATABASE_URL) {
    throw new Error("Pha rivals-undo thiếu DB_URL.");
  }

  const restored = await undoRivalSamples();
  if (!restored) {
    throw new Error("Không còn bản mẫu cũ để hoàn tác.");
  }

  console.log("Đã hoàn tác mẫu về bản trước.");
}
