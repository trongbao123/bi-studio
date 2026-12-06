// Kho SFX dùng mãi cho EDL (Sound Designer, §7.2): mỗi mô tả sinh 1 lần bằng AudioLDM2 trên Kaggle rồi cache
// theo mô tả — không sinh lại mỗi video. Đồng bộ với release "sfx-library" nằm ngoài file này (như tts-cache.tar
// của release.ts), file ở đây chỉ làm việc với thư mục cache cục bộ `dir` đã đồng bộ sẵn.
// Thiếu cache: xếp vào hàng đợi cho 1 kernel AudioLDM2 gom nhiều mô tả, lần gọi này trả NGAY tiếng có sẵn gần nhất
// (không chặn EDL chờ kernel) — kho trống hoàn toàn thì trả 1 tiếng câm ngắn, không ném lỗi, không hỏng dựng video.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SfxType } from "@/lib/crew/channel-style";
import { createDataset, deleteDataset, downloadTo, kaggleAuth, KERNEL_TIMEOUT_MINUTES, kernelOutput, pushKernel, queueTimeoutNotice, recordGpuUsage, waitKernel } from "./kaggle";

const QUEUE_FILE = "sfx-queue.json";
const AUDIOLDM_SCRIPT = path.join(process.cwd(), "kaggle/audioldm/run.py");
const MS_PER_MINUTE = 60_000;
const MS_PER_SECOND = 1000;

const SILENT_SFX_SECONDS = 1;
const WAV_SAMPLE_RATE = 48000;
const WAV_CHANNELS = 1;
const BITS_PER_BYTE = 8;
const WAV_BITS_PER_SAMPLE = 16;
const WAV_BYTES_PER_SAMPLE = WAV_BITS_PER_SAMPLE / BITS_PER_BYTE;
const WAV_HEADER_BYTES = 44;
/** Vị trí ghi từng trường trong header WAV chuẩn (RIFF/WAVE/fmt /data) — cố định theo định dạng, không phải số tuỳ chọn. */
const WAV_OFFSET = { RIFF_SIZE: 4, WAVE: 8, FMT_CHUNK: 12, FMT_CHUNK_SIZE: 16, AUDIO_FORMAT_PCM: 20, CHANNELS: 22, SAMPLE_RATE: 24, BYTE_RATE: 28, BLOCK_ALIGN: 32, BITS_PER_SAMPLE: 34, DATA_CHUNK: 36, DATA_SIZE: 40 } as const;
const PCM_FORMAT_CODE = 1;
const FMT_CHUNK_SIZE_PCM = 16;
const RIFF_HEADER_SIZE_FIELD_BYTES = 8;

/** Loại liền kề để tìm "tiếng gần nhất" khi `type` đang cần CHƯA có mô tả nào sinh xong — một bước, không bắc cầu tiếp. */
export const SFX_NEAREST_TYPE: Record<SfxType, SfxType> = {
  drum: "impact",
  shout: "horn",
  horn: "shout",
  fire: "wind",
  water: "rain",
  wind: "whoosh",
  thunder: "impact",
  impact: "thunder",
  whoosh: "wind",
  rain: "water",
};

/** Khoá cache ổn định theo mô tả (chuẩn hoá khoảng trắng/hoa-thường) — văn khác nhau chút không sinh lại tốn GPU. */
export function sfxCacheKey(description: string): string {
  const normalized = description.trim().toLowerCase().replace(/\s+/g, " ");
  return createHash("sha1").update(normalized).digest("hex").slice(0, 16);
}

const typeDir = (dir: string, type: SfxType) => path.join(dir, type);

/** File cache của đúng mô tả trong một loại — chỉ tồn tại khi đã sinh/tải xong (không để lại file dở). */
export const sfxCacheFile = (dir: string, type: SfxType, description: string): string => path.join(typeDir(dir, type), `${sfxCacheKey(description)}.wav`);

async function fileReady(file: string): Promise<boolean> {
  return stat(file).then((s) => s.isFile() && s.size > 0, () => false);
}

/** File .wav có sẵn gần nhất (theo mtime) trong một thư mục loại; thư mục chưa có gì thì null. */
async function latestWavIn(dir: string): Promise<string | null> {
  const names = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".wav"));
  if (!names.length) return null;
  const withTime = await Promise.all(names.map(async (f) => ({ file: path.join(dir, f), mtime: (await stat(path.join(dir, f))).mtimeMs })));
  withTime.sort((a, b) => b.mtime - a.mtime);
  return withTime[0].file;
}

/** Tiếng có sẵn gần nhất cho `type`: cùng loại trước, hết thì sang loại liền kề (SFX_NEAREST_TYPE). */
export async function nearestCachedSfx(dir: string, type: SfxType): Promise<string | null> {
  return (await latestWavIn(typeDir(dir, type))) ?? latestWavIn(typeDir(dir, SFX_NEAREST_TYPE[type]));
}

export type SfxQueueEntry = { type: SfxType; description: string };

async function readQueue(dir: string): Promise<SfxQueueEntry[]> {
  try {
    return JSON.parse(await readFile(path.join(dir, QUEUE_FILE), "utf8")) as SfxQueueEntry[];
  } catch {
    return [];
  }
}

const writeQueue = (dir: string, queue: SfxQueueEntry[]) => writeFile(path.join(dir, QUEUE_FILE), JSON.stringify(queue));

/** Thêm mô tả còn thiếu vào hàng đợi sinh AudioLDM2 (gom nhiều mô tả vào 1 kernel); trùng loại+mô tả thì không thêm lại. */
export async function queueSfxGeneration(dir: string, type: SfxType, description: string): Promise<void> {
  const queue = await readQueue(dir);
  if (queue.some((e) => e.type === type && sfxCacheKey(e.description) === sfxCacheKey(description))) return;
  await mkdir(dir, { recursive: true });
  await writeQueue(dir, [...queue, { type, description }]);
}

/** Các mô tả đang chờ kernel AudioLDM2 sinh — dùng để chạy `runSfxQueue` hoặc hiển thị GPU Center. */
export const pendingSfxQueue = (dir: string): Promise<SfxQueueEntry[]> => readQueue(dir);

/** WAV mono câm hợp lệ (không cần ffmpeg) — chặn cuối khi kho trống hoàn toàn, không có tiếng "gần nhất" nào để trả. */
async function writeSilentWav(file: string, seconds = SILENT_SFX_SECONDS): Promise<void> {
  const dataBytes = Math.round(seconds * WAV_SAMPLE_RATE) * WAV_BYTES_PER_SAMPLE;
  const buf = Buffer.alloc(WAV_HEADER_BYTES + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(WAV_HEADER_BYTES - RIFF_HEADER_SIZE_FIELD_BYTES + dataBytes, WAV_OFFSET.RIFF_SIZE);
  buf.write("WAVE", WAV_OFFSET.WAVE);
  buf.write("fmt ", WAV_OFFSET.FMT_CHUNK);
  buf.writeUInt32LE(FMT_CHUNK_SIZE_PCM, WAV_OFFSET.FMT_CHUNK_SIZE);
  buf.writeUInt16LE(PCM_FORMAT_CODE, WAV_OFFSET.AUDIO_FORMAT_PCM);
  buf.writeUInt16LE(WAV_CHANNELS, WAV_OFFSET.CHANNELS);
  buf.writeUInt32LE(WAV_SAMPLE_RATE, WAV_OFFSET.SAMPLE_RATE);
  buf.writeUInt32LE(WAV_SAMPLE_RATE * WAV_CHANNELS * WAV_BYTES_PER_SAMPLE, WAV_OFFSET.BYTE_RATE);
  buf.writeUInt16LE(WAV_CHANNELS * WAV_BYTES_PER_SAMPLE, WAV_OFFSET.BLOCK_ALIGN);
  buf.writeUInt16LE(WAV_BITS_PER_SAMPLE, WAV_OFFSET.BITS_PER_SAMPLE);
  buf.write("data", WAV_OFFSET.DATA_CHUNK);
  buf.writeUInt32LE(dataBytes, WAV_OFFSET.DATA_SIZE);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, buf);
}

/**
 * File tiếng cho `type`/`description` trong kho `dir`: có cache thì trả luôn; thiếu thì xếp hàng sinh AudioLDM2
 * và TRẢ NGAY tiếng có sẵn gần nhất (không chặn EDL chờ kernel) — kho trống hoàn toàn thì trả 1 tiếng câm ngắn.
 */
export async function sfxFor(type: SfxType, description: string, dir: string): Promise<string> {
  const file = sfxCacheFile(dir, type, description);
  if (await fileReady(file)) return file;
  await queueSfxGeneration(dir, type, description);
  const nearest = await nearestCachedSfx(dir, type);
  if (nearest) return nearest;
  const silent = path.join(dir, "silence.wav");
  await writeSilentWav(silent);
  return silent;
}

type KaggleOutputFiles = { files: { fileName: string; url: string }[] };

const sfxJobsPayload = (queue: SfxQueueEntry[]) => ({ items: queue.map((e) => ({ key: sfxCacheKey(e.description), type: e.type, description: e.description })) });

async function installSfxResult(dir: string, entry: SfxQueueEntry, url: string): Promise<void> {
  const target = sfxCacheFile(dir, entry.type, entry.description);
  await mkdir(path.dirname(target), { recursive: true });
  await downloadTo(url, target);
}

/** Khớp output kernel với hàng đợi: tải được thì tính vào `generated`, thiếu thì giữ lại `remaining` (chờ lượt sau). */
async function collectSfxResults(dir: string, queue: SfxQueueEntry[], out: KaggleOutputFiles): Promise<{ generated: number; remaining: SfxQueueEntry[] }> {
  let generated = 0;
  const remaining: SfxQueueEntry[] = [];
  for (const entry of queue) {
    const remote = out.files.find((f) => f.fileName === `sfx-${sfxCacheKey(entry.description)}.wav`);
    if (!remote) {
      remaining.push(entry);
      continue;
    }
    await installSfxResult(dir, entry, remote.url);
    generated++;
  }
  return { generated, remaining };
}

export type SfxQueueRunResult = { generated: number; queued: number; reason: string | null; kernelUrl?: string };

/**
 * Gom cả hàng đợi vào 1 kernel AudioLDM2 (Kaggle), tải mô tả sinh được vào cache, giữ lại mô tả lỗi cho lượt sau.
 * Không có hàng đợi → bỏ qua ngay (không tốn kernel). Không ném — lỗi Kaggle chỉ giữ hàng đợi nguyên, dùng tiếp "gần nhất".
 */
export async function runSfxQueue(dir: string): Promise<SfxQueueRunResult> {
  const queue = await pendingSfxQueue(dir);
  if (!queue.length) return { generated: 0, queued: 0, reason: null };
  const auth = kaggleAuth();
  if (!auth) return { generated: 0, queued: queue.length, reason: "thiếu KAGGLE_API_TOKEN / KAGGLE_USERNAME" };
  const stamp = Date.now();
  const datasetSlug = `mts-sfx-data-${stamp.toString(36)}`;
  const kernelSlug = `mts-sfx-run-${stamp.toString(36)}`;
  const jobsFile = path.join(dir, `sfx-jobs-${stamp}.json`);
  try {
    await writeFile(jobsFile, JSON.stringify(sfxJobsPayload(queue)));
    await createDataset(auth, { slug: datasetSlug, title: datasetSlug, files: [{ name: "jobs.json", path: jobsFile }] });
    const kernelUrl = await pushKernel(auth, { slug: kernelSlug, title: kernelSlug, datasetSlug, scriptPath: AUDIOLDM_SCRIPT });
    const waited = await waitKernel(auth, kernelSlug, { deadline: stamp + KERNEL_TIMEOUT_MINUTES * MS_PER_MINUTE });
    // Hàng chờ GPU quá hạn = kernel CHƯA TỪNG chạy — không ghi giờ GPU (khác "timeout"/"failed", kernel đó có chạy thật).
    if (waited.phase === "queue-timeout") return { generated: 0, queued: queue.length, reason: queueTimeoutNotice(waited.queueMinutes ?? 0, "giữ hàng đợi, dùng tiếng gần nhất"), kernelUrl };
    await recordGpuUsage(Math.round((Date.now() - stamp) / MS_PER_SECOND));
    if (waited.phase === "timeout") return { generated: 0, queued: queue.length, reason: `Kaggle quá hạn chờ (${KERNEL_TIMEOUT_MINUTES} phút)`, kernelUrl };
    const { generated, remaining } = await collectSfxResults(dir, queue, await kernelOutput(auth, kernelSlug));
    await writeQueue(dir, remaining);
    return { generated, queued: queue.length, reason: waited.phase === "failed" && !generated ? "kernel AudioLDM2 lỗi — giữ hàng đợi" : null, kernelUrl };
  } catch (e) {
    return { generated: 0, queued: queue.length, reason: `lỗi Kaggle: ${e instanceof Error ? e.message : String(e)}` };
  } finally {
    await deleteDataset(auth, datasetSlug).catch(() => {});
    await rm(jobsFile, { force: true });
  }
}
