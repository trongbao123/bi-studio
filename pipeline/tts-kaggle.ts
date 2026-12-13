// Đọc giọng VieNeu trên Kaggle (TTS_HOST=kaggle | kaggle-cpu): đẩy kernel SỚM (trước bước LLM) để đọc song song, tải wav về
// ĐÚNG tên file cache của narrate() + markTts → narrate() không đổi, đoạn nào Kaggle không làm được thì narrate() đọc local.
// start/finish KHÔNG ném lỗi: Kaggle hỏng chỉ làm mất phần tăng tốc, không làm hỏng video. Kernel không chứa secret.
import { createHash } from "node:crypto";
import { access, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { duration } from "./ffmpeg";
import { gpuMinutes } from "./i2v-plan";
import { createDataset, deleteDataset, downloadTo, gpuQuota, kaggleAuth, KERNEL_TIMEOUT_MINUTES, kernelOutput, pushKernel, queueTimeoutNotice, recordGpuUsage, waitKernel } from "./kaggle";
import type { SpeechTurn } from "./tts";
import { VIENEU_PREFIX } from "./tts-vieneu";
import { castChunkFile, markTts, ttsChunkFile, ttsChunks } from "./tts-cache";
import { effectiveCues } from "./narration";
import type { Cue } from "./text";
import type { Narration } from "./render";

/** Tên file `align.json` mà kernel ghi khi `align=1` trong jobs.json (WhisperX chạy chung kernel TTS, §7.2). */
const ALIGN_FILE = "align.json";

export type TtsHost = "local" | "kaggle" | "kaggle-cpu";

/** `WHISPER_ALIGN=1` (mặc định tắt) — chưa đo xong lệch thật (spike 2/12/2026, 2/2 kernel lỗi môi trường) nên giữ tắt. */
export function whisperAlignEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.WHISPER_ALIGN === "1";
}

/** `TTS_HOST` (biến repo): local (mặc định) | kaggle (GPU) | kaggle-cpu. Giá trị lạ → local. */
export function ttsHost(env: Record<string, string | undefined> = process.env): TtsHost {
  const host = env.TTS_HOST?.trim().toLowerCase();
  return host === "kaggle" || host === "kaggle-cpu" ? host : "local";
}

/** Đo 1/12/2026 (spike P0, T4): cuda 6,97× thời gian thực, CPU 0,87×; nạp model + cài gói ~4 phút. */
const GPU_REALTIME_FACTOR = 6.5;
const CPU_REALTIME_FACTOR = 0.8;
const SECONDS_PER_CHAR = 0.078;
const KERNEL_OVERHEAD_SECONDS = 240;
const MAX_KERNEL_MINUTES = 540;
const CPU_TIMEOUT_MARGIN = 1.3;
/** Chỉ đẩy khi quota còn ≥ 1,5× ước tính (kernel chậm hơn dự kiến không làm cạn quota của các việc khác). */
const QUOTA_MARGIN = 1.5;
/** Tốc độ đọc hợp lý (giây/ký tự) của file tải về — ngoài khoảng là file hỏng/rỗng, bỏ để narrate() đọc local. */
const MIN_SECONDS_PER_CHAR = 0.03;
const MAX_SECONDS_PER_CHAR = 0.2;
/** Số kernel tối đa cho cùng một bộ đoạn: lần hai vẫn thiếu thì để máy này đọc, không đốt thêm GPU. */
const MAX_ATTEMPTS = 2;
const WAIT_SLACK_MINUTES = 15;
const SECONDS_PER_MINUTE = 60;
const MS_PER_MINUTE = 60_000;
const KERNEL_SCRIPT = path.join(process.cwd(), "kaggle/vieneu/run.py");
const WORKER_SCRIPT = path.join(import.meta.dirname, "tts_vieneu.py");
const SESSION_FILE = "kaggle-tts.json";

/** Phiên đã đẩy lên Kaggle, ghi vào `dir/kaggle-tts.json` để chạy lại không đẩy kernel mới (tránh đốt GPU hai lần). */
export type KaggleTtsSession = {
  kernelSlug: string;
  datasetSlug: string;
  kernelUrl: string;
  startedAt: number;
  timeoutMinutes: number;
  gpu: boolean;
  /** Chỉ số các đoạn đã nhờ Kaggle đọc. */
  indices: number[];
  /** Băm giọng + nội dung các đoạn: nội dung đổi thì phiên cũ không dùng lại. */
  fingerprint: string;
  /** "expired" = kernel đã bị xoá vì hàng chờ GPU quá hạn (AC-1) — KHÔNG dùng lại, chỉ `attempts` còn gạn số lần thử. */
  state: "pending" | "done" | "expired";
  attempts: number;
};

export type KaggleTtsOutcome = { cancelled?: boolean; alignmentDownloaded?: boolean; downloaded: number; requested: number; gpuSeconds: number; reason: string | null };

/** Giọng + nơi đọc: đủ để tính đúng các đoạn narrate() sẽ đọc. */
export type KaggleTtsRequest = {
  text: string;
  dir: string;
  /** Giọng có tiền tố, đúng chuỗi truyền cho narrate() (vd "vieneu-Đức Trí"). */
  voice: string;
  /** Tên giọng VieNeu (vd "Đức Trí"). */
  narrator: string;
  gpu: boolean;
  groups?: SpeechTurn[][];
  /** WhisperX căn mốc phụ đề theo giọng thật, chạy chung kernel TTS (không tốn kernel GPU mới); mặc định false. */
  align?: boolean;
};

type Chunk = { narrator?: string; index: number; text: string; file: string };

/** Ước phút GPU của một lượt (giây âm thanh ÷ hệ số đo được + nạp model), làm tròn lên. */
export function estimateGpuMinutes(chars: number): number {
  return gpuMinutes((chars * SECONDS_PER_CHAR) / GPU_REALTIME_FACTOR + KERNEL_OVERHEAD_SECONDS);
}

/** Hạn kernel (phút): GPU theo mặc định của pipeline; CPU chậm hơn thời gian thực nên tính theo độ dài, tối đa 9 giờ của Kaggle. */
export function kernelTimeoutMinutes(chars: number, gpu: boolean): number {
  if (gpu) return KERNEL_TIMEOUT_MINUTES;
  const minutes = Math.ceil(((chars * SECONDS_PER_CHAR) / CPU_REALTIME_FACTOR + KERNEL_OVERHEAD_SECONDS) / SECONDS_PER_MINUTE);
  return Math.min(MAX_KERNEL_MINUTES, Math.max(KERNEL_TIMEOUT_MINUTES, Math.ceil(minutes * CPU_TIMEOUT_MARGIN)));
}

/** Quota GPU còn đủ cho lượt này không; không đọc được quota (null) thì cứ đẩy — Kaggle tự từ chối khi hết. */
export function quotaAllows(quota: { usedSeconds: number; totalSeconds: number } | null, estimatedMinutes: number): boolean {
  if (!quota) return true;
  const remainingMinutes = (quota.totalSeconds - quota.usedSeconds) / SECONDS_PER_MINUTE;
  return remainingMinutes >= estimatedMinutes * QUOTA_MARGIN;
}

/** File tải về có độ dài ra tiếng người đọc hợp lý so với số ký tự không. */
export function plausibleSeconds(seconds: number, chars: number): boolean {
  const perChar = seconds / Math.max(chars, 1);
  return perChar >= MIN_SECONDS_PER_CHAR && perChar <= MAX_SECONDS_PER_CHAR;
}

/** Tên file Kaggle ghi cho đoạn thứ `index` (đặt theo chỉ số — giọng có dấu chỉ nằm trong JSON). */
export const remoteChunkName = (index: number) => `tts-${String(index).padStart(3, "0")}.wav`;

const exists = (file: string) => access(file).then(() => true, () => false);

const fingerprintOf = (narrator: string, chunks: Chunk[]) => createHash("sha1").update(JSON.stringify([narrator, chunks.map((c) => [c.index, c.text, c.narrator, path.basename(c.file)])])).digest("hex");

/** Các đoạn của `text` mà narrate() sẽ đọc, kèm tên file cache đúng như narrate() đặt. */
export function chunksOf(o: Pick<KaggleTtsRequest, "text" | "dir" | "voice" | "groups">): Chunk[] {
  if (o.groups) return o.groups.map((group, index) => ({
    index, narrator: group[0].voice.slice(VIENEU_PREFIX.length), text: group.map((turn) => turn.text).join(" "), file: castChunkFile(o.dir, group, index),
  }));
  return ttsChunks(o.text).map((sentenceList, index) => ({ index, text: sentenceList.join(" "), file: ttsChunkFile(o.dir, o.voice, index) }));
}

/** Đoạn đã có file giọng dùng được: có wav và (chưa có dấu văn bản, hoặc dấu khớp) — cùng luật với dropStaleTts. */
async function isCached(chunk: Chunk): Promise<boolean> {
  if (!(await exists(chunk.file))) return false;
  const said = await readFile(`${chunk.file}.txt`, "utf8").catch(() => null);
  return said === null || said === chunk.text;
}

/** Xoá file giọng cũ của đoạn (cả bản tăng tốc `-x…`) khi văn bản đổi, để Kaggle ghi bản mới. */
async function dropChunkFamily(chunk: Chunk): Promise<void> {
  const dir = path.dirname(chunk.file);
  const stem = path.basename(chunk.file, ".wav");
  for (const name of await readdir(dir).catch(() => [] as string[])) {
    const sameChunk = name === `${stem}.wav` || name === `${stem}.wav.txt` || (name.startsWith(`${stem}-x`) && name.endsWith(".wav"));
    if (sameChunk) await rm(path.join(dir, name), { force: true });
  }
}

async function readSession(dir: string): Promise<KaggleTtsSession | null> {
  try {
    return JSON.parse(await readFile(path.join(dir, SESSION_FILE), "utf8")) as KaggleTtsSession;
  } catch {
    return null;
  }
}

const writeSession = (dir: string, session: KaggleTtsSession) => writeFile(path.join(dir, SESSION_FILE), JSON.stringify(session));

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function skip(reason: string): null {
  console.log(`  TTS Kaggle: ${reason} — đọc local`);
  return null;
}

/** Đẩy các đoạn CHƯA có cache lên Kaggle. Trả null khi không cần/không đẩy được (lý do đã log) — không bao giờ ném. */
export async function startKaggleTts(o: KaggleTtsRequest): Promise<KaggleTtsSession | null> {
  const auth = kaggleAuth();
  if (!auth) return skip("thiếu KAGGLE_API_TOKEN / KAGGLE_USERNAME");
  let datasetSlug: string | null = null;
  try {
    const all = chunksOf(o);
    const missing = (await Promise.all(all.map(async (c) => ((await isCached(c)) ? null : c)))).filter((c): c is Chunk => c !== null);
    if (!missing.length) return skip("mọi đoạn đã có file giọng");
    const fingerprint = fingerprintOf(o.narrator, missing);
    const previous = await readSession(o.dir);
    const reuse = previous?.fingerprint === fingerprint ? previous : null;
    if (reuse?.state === "pending") {
      console.log(`  TTS Kaggle: dùng lại kernel đã đẩy ${reuse.kernelUrl} (không đẩy mới)`);
      return reuse;
    }
    if (reuse && reuse.attempts >= MAX_ATTEMPTS) return skip(`Kaggle đã thử ${reuse.attempts} lần mà vẫn thiếu đoạn`);

    const chars = missing.reduce((n, c) => n + c.text.length, 0);
    const estimated = estimateGpuMinutes(chars);
    if (o.gpu && !quotaAllows(await gpuQuota(), estimated)) return skip(`quota GPU Kaggle không đủ cho ~${estimated} phút`);

    await Promise.all(missing.map(dropChunkFamily));
    await mkdir(o.dir, { recursive: true });
    const stamp = Date.now();
    datasetSlug = `mts-tts-data-${stamp.toString(36)}`;
    const kernelSlug = `mts-tts-run-${stamp.toString(36)}`;
    const jobsFile = path.join(o.dir, `kaggle-tts-jobs-${stamp}.json`);
    await writeFile(jobsFile, JSON.stringify({ device: o.gpu ? "cuda" : "cpu", voice: o.narrator, align: o.align && missing.length === all.length, alignment_voice: o.voice, items: missing.map((c) => ({ i: c.index, text: c.text, voice: c.narrator })) }));
    console.log(`● TTS Kaggle ${o.gpu ? "GPU" : "CPU"}: đẩy ${missing.length}/${all.length} đoạn (${chars} ký tự)`);
    await createDataset(auth, { slug: datasetSlug, title: datasetSlug, files: [{ name: "jobs.json", path: jobsFile }, { name: "tts_vieneu.py", path: WORKER_SCRIPT }] });
    const timeoutMinutes = kernelTimeoutMinutes(chars, o.gpu);
    const kernelUrl = await pushKernel(auth, { slug: kernelSlug, title: kernelSlug, datasetSlug, scriptPath: KERNEL_SCRIPT, gpu: o.gpu, timeoutMinutes });
    await rm(jobsFile, { force: true });
    const session: KaggleTtsSession = { kernelSlug, datasetSlug, kernelUrl, startedAt: Date.now(), timeoutMinutes, gpu: o.gpu, indices: missing.map((c) => c.index), fingerprint, state: "pending", attempts: (reuse?.attempts ?? 0) + 1 };
    await writeSession(o.dir, session);
    return session;
  } catch (e) {
    if (datasetSlug) await deleteDataset(auth, datasetSlug);
    return skip(`đẩy kernel lỗi: ${errorText(e)}`);
  }
}

/** Tải một file giọng về cạnh cache: ghi dấu văn bản TRƯỚC khi đổi tên để narrate() không bao giờ thấy wav không dấu. */
async function installChunk(chunk: Chunk, url: string): Promise<boolean> {
  const incoming = `${chunk.file}.kaggle.wav`;
  try {
    await downloadTo(url, incoming);
    if (!plausibleSeconds(await duration(incoming), chunk.text.length)) throw new Error("độ dài âm thanh bất thường");
    await markTts(chunk.file, chunk.text);
    await rename(incoming, chunk.file);
    return true;
  } catch (e) {
    console.warn(`  ⚠ TTS Kaggle: đoạn ${chunk.index} bỏ (${errorText(e)}) — đọc local`);
    await rm(incoming, { force: true });
    return false;
  }
}

type KaggleOutputFiles = { files: { fileName: string; url: string }[] };

type DownloadRequest = { session: KaggleTtsSession; chunks: Chunk[]; out: KaggleOutputFiles };

async function downloadChunks(o: DownloadRequest): Promise<number> {
  const wanted = new Map(o.chunks.filter((c) => o.session.indices.includes(c.index)).map((c) => [remoteChunkName(c.index), c]));
  let downloaded = 0;
  for (const remote of o.out.files) {
    const chunk = wanted.get(path.basename(remote.fileName));
    if (chunk && (await installChunk(chunk, remote.url))) downloaded++;
  }
  return downloaded;
}

/** Tải `align.json` (mốc WhisperX) về `dir` nếu kernel có ghi ra — không bắt buộc, thiếu thì bỏ qua lặng lẽ. */
async function downloadAlignFile(out: KaggleOutputFiles, dir: string): Promise<boolean> {
  const remote = out.files.find((f) => f.fileName === ALIGN_FILE);
  if (!remote) return false;
  try {
    await downloadTo(remote.url, path.join(dir, ALIGN_FILE));
    return true;
  } catch (error) {
    console.warn(`  ⚠ TTS Kaggle: tải align.json lỗi (${errorText(error)}) — giữ mốc silencedetect`);
    return false;
  }
}

/**
 * `align.json` kernel ghi ra: `cues` kèm "vân tay" (`voice` + `textsHash` + tổng số đoạn `chunks`) của ĐÚNG lượt
 * đọc đã sinh ra nó — caller (`matchesAlignFingerprint`) phải so khớp với giọng/văn bản ĐANG đọc trước khi dùng,
 * vì align.json cũ (giọng/văn bản khác, hoặc còn sót từ video khác dùng chung `dir`) áp vào sẽ ra mốc sai hẳn.
 */
export type AlignedCuesFile = { voice: string; textsHash: string; chunks: number; cues: Cue[] };

/** Băm nội dung các đoạn theo ĐÚNG thứ tự đọc — PHẢI khớp thuật toán Python (`run_align`, `kaggle/vieneu/run.py`: `sha1("\n".join(texts))`). */
export const alignTextsHash = (chunkTexts: string[]): string => createHash("sha1").update(chunkTexts.join("\n")).digest("hex");

type AlignFingerprint = { voice: string; chunkTexts: string[] };

/**
 * `align.json` chỉ dùng được khi: đúng giọng, đúng văn bản (băm khớp) VÀ phủ đủ mọi đoạn đã đọc (`chunks` khớp
 * số đoạn hiện tại) — thiếu một đoạn cũng bỏ cả file, không dùng từng phần (lệch offset các đoạn sau).
 */
export function matchesAlignFingerprint(file: AlignedCuesFile | null, o: AlignFingerprint): boolean {
  if (!file) return false;
  return file.voice === o.voice && file.chunks === o.chunkTexts.length && file.textsHash === alignTextsHash(o.chunkTexts);
}

/** Đọc thô `dir/align.json` (mốc WhisperX, §7.2); thiếu/hỏng file → null. KHÔNG tự kiểm vân tay — gọi `matchesAlignFingerprint`. */
export async function alignedCues(dir: string): Promise<AlignedCuesFile | null> {
  try {
    const raw = JSON.parse(await readFile(path.join(dir, ALIGN_FILE), "utf8")) as Partial<AlignedCuesFile>;
    if (typeof raw.voice !== "string" || typeof raw.textsHash !== "string" || typeof raw.chunks !== "number" || !Array.isArray(raw.cues)) return null;
    const cues = raw.cues;
    const hasValidCues = cues.length > 0 && cues.every((cue) => Number.isFinite(cue?.start)
      && Number.isFinite(cue?.end) && typeof cue?.text === "string" && cue.text.trim().length > 0);
    if (!hasValidCues) return null;
    return { voice: raw.voice, textsHash: raw.textsHash, chunks: raw.chunks, cues };
  } catch {
    return null;
  }
}

type NarrationAlignment = {
  narration: Narration;
  dir: string;
  voice: string;
  text: string;
  tempo: number;
};

/** Căn lại phụ đề của đúng lượt TTS Kaggle. Mốc WhisperX tính trên audio trước khi tăng tốc. */
export async function withAlignedCues({ narration, dir, voice, text, tempo }: NarrationAlignment): Promise<Narration> {
  if (!whisperAlignEnabled()) return narration;
  const chunkTexts = chunksOf({ text, dir, voice }).map((chunk) => chunk.text);
  const file = await alignedCues(dir);
  if (!file || !matchesAlignFingerprint(file, { voice, chunkTexts })) return narration;

  const cues = file.cues.map((cue) => ({ ...cue, start: cue.start / tempo, end: Math.min(cue.end / tempo, narration.seconds) }));
  if (cues.some((cue) => !Number.isFinite(cue.start) || cue.start < 0 || cue.end <= cue.start)) return narration;
  return { ...narration, cues: effectiveCues(narration.cues, cues) };
}

/** Chờ kernel xong, tải các đoạn đã đọc về cache, ghi giờ GPU. Không ném: thiếu đoạn nào thì narrate() đọc local đoạn đó. */
export async function finishKaggleTts(o: KaggleTtsRequest & { session: KaggleTtsSession }): Promise<KaggleTtsOutcome> {
  const { session } = o;
  const outcome = (downloaded: number, gpuSeconds: number, reason: string | null): KaggleTtsOutcome => ({ downloaded, requested: session.indices.length, gpuSeconds, reason });
  const auth = kaggleAuth();
  if (!auth) return outcome(0, 0, "thiếu KAGGLE_API_TOKEN / KAGGLE_USERNAME");
  try {
    const deadline = session.startedAt + (session.timeoutMinutes + WAIT_SLACK_MINUTES) * MS_PER_MINUTE;
    const waited = await waitKernel(auth, session.kernelSlug, { deadline, gpu: session.gpu });
    if (waited.phase === "timeout") return outcome(0, 0, `Kaggle quá hạn chờ (${session.timeoutMinutes} phút)`);
    if (waited.phase === "queue-timeout") {
      // Kernel đã bị waitKernel xoá (giải slot) — đánh dấu phiên hết hiệu lực để lượt sau KHÔNG dùng lại
      // (reuse "pending" sẽ chờ thêm 15 phút rồi lại gặp 404 bị hiểu nhầm là "queued", lặp mãi).
      await writeSession(o.dir, { ...session, state: "expired" });
      await deleteDataset(auth, session.datasetSlug);
      return outcome(0, 0, queueTimeoutNotice(waited.queueMinutes ?? 0, "đọc local"));
    }
    const gpuSeconds = Math.round((Date.now() - session.startedAt) / 1000);
    const out = await kernelOutput(auth, session.kernelSlug);
    const chunks = chunksOf(o);
    const downloaded = await downloadChunks({ session, chunks, out });
    const alignmentDownloaded = Boolean(o.align && downloaded === chunks.length && await downloadAlignFile(out, o.dir));
    if (session.gpu) await recordGpuUsage(gpuSeconds, undefined, "voice");
    await writeSession(o.dir, { ...session, state: "done" });
    await deleteDataset(auth, session.datasetSlug);
    const missing = session.indices.length - downloaded;
    const kernelNote = waited.phase === "failed" ? ` (kernel lỗi${waited.message ? `: ${waited.message.slice(0, 100)}` : ""})` : "";
    const ttsOutcome = outcome(downloaded, gpuSeconds, missing ? `${missing}/${session.indices.length} đoạn thiếu${kernelNote}` : null);
    return { ...ttsOutcome, ...(alignmentDownloaded && { alignmentDownloaded }), ...(waited.cancelled && { cancelled: true }) };
  } catch (e) {
    return outcome(0, 0, `lỗi Kaggle: ${errorText(e)}`);
  }
}

/** Bộ máy đầu tiên đủ điều kiện prefetch trên Kaggle: VieNeu đọc liền mạch (natural). Không có → null. */
export function kaggleTtsEngine<E extends { name: string; natural?: boolean }>(engines: E[], host: TtsHost = ttsHost()): E | null {
  const first = engines[0];
  return host !== "local" && first?.name === "VieNeu" && first.natural ? first : null;
}

/**
 * Bắt đầu đẩy NGAY (không chặn) và trả `join` để chờ + tải về ngay trước bước đọc. `join` không ném, gọi nhiều lần an toàn.
 * Gọi trước bước LLM để Kaggle đọc song song với viết meta/cảnh.
 */
export function prefetchKaggleTts(request: Omit<KaggleTtsRequest, "gpu">, host: Exclude<TtsHost, "local">): { join: () => Promise<KaggleTtsOutcome | null> } {
  const full = { ...request, gpu: host === "kaggle" };
  const started = startKaggleTts(full);
  let joined: Promise<KaggleTtsOutcome | null> | null = null;
  const join = () =>
    (joined ??= started.then(async (session) => {
      if (!session) return null;
      console.log(`  TTS Kaggle: ${session.kernelUrl}`);
      let outcome = await finishKaggleTts({ ...full, session });
      if (full.gpu && outcome.cancelled && outcome.downloaded === 0 && session.attempts < MAX_ATTEMPTS) {
        console.warn(`  Kaggle đã hủy ${session.kernelSlug} trước khi trả audio; thử lại trên GPU.`);
        const retry = await startKaggleTts(full);
        if (retry) {
          console.log(`  TTS Kaggle: ${retry.kernelUrl}`);
          outcome = await finishKaggleTts({ ...full, session: retry });
        }
      }
      const note = outcome.reason ? ` — ${outcome.reason}; phần thiếu đọc local` : "";
      console.log(`  TTS Kaggle: ${outcome.downloaded}/${outcome.requested} đoạn về${note} · ${(outcome.gpuSeconds / SECONDS_PER_MINUTE).toFixed(1)} phút kernel`);
      return outcome;
    }));
  return { join };
}
