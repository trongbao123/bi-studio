import { appendFile, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { textProvider } from "@/lib/ai";
import { readCaptions } from "./captions";
import type { Cast } from "./cast";
import { describeEpisode, writeCopy, type EpisodeCopy, type SectionMark } from "./episode-copy";
import { DESK_FILE, DETECTIVE_STAGE, STEP_STATE, TEXT_ENCODING } from "./detective.constant";
import { designCast, directScenes, pronounceNames, type SceneParts } from "./direct";
import { downloadFiles, ensureDraftRelease, listFiles, removeFiles, uploadFiles } from "./episode-files";
import { machineProblems, voiceProblems } from "./machine-check";
import { measureVideo, measureVoice } from "./measure";
import { canRetry, FINAL_STEP, startSecondAttempt } from "./retry";
import { buildVoicePlan, isSpeechClip, type VoicePlan } from "./script-plan";
import type { EpisodeDesk, FailureReport } from "./video-state";

const WORK = "ve2d";
const VIDEO_FILE = "long.mp4";
const THUMBNAIL_FILE = "thumbnail.jpg";
const SECONDS_PER_MINUTE = 60;
const CLOCK_DIGITS = 2;
const MEDIA_PARTS = ["giong", "hinh", "tieng"] as const;
const KEYED_FILE = /-([0-9a-f]{10})(?:-\d+)?\.[a-z0-9]+$/;
const FAILURE_FILE = /^loi-/;
const PLAN_JOB = "ke-hoach";
const JOB_RESULT = { failure: "failure", cancelled: "cancelled" } as const;

/** Thứ mọi bước cùng cần. */
export interface StageContext {
  /** Nơi nhận việc và ghi kết quả. */
  desk: EpisodeDesk;
  /** Mã nhận từ workflow: số, hoặc `thu-<tên>`. */
  videoId: string;
  /** Release giữ file của tập. */
  tag: string;
  /** Khoá nội dung; rỗng ở bước nhận việc. */
  key: string;
  /** Mã lượt chạy, để đọc đúng file lỗi của lượt này. */
  runId: string;
}

/** `moc.json` do ve2d/ghep-giong.py ghi. */
interface EpisodeMarks {
  het: number;
  moc: ({ doan: number; a: number } | { dung: number; a: number })[];
  nghe: { id: string; a: number; loi: string }[];
}

const workFile = (name: string) => path.join(WORK, name);
function keyedName(name: string, key: string): string {
  const fileName = `${name}-${key}.json`;

  return fileName;
}

const temporaryDirectory = () => {
  const prefix = path.join(tmpdir(), "tap-");

  return mkdtemp(prefix);
};

const readJson = async <Value>(file: string) => {
  const text = await readFile(file, TEXT_ENCODING);

  return JSON.parse(text) as Value;
};

async function writeJson(file: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value);
  await writeFile(file, body);
}

/** File kết quả của lượt trước; null khi chưa có. */
async function restored<Value>({ tag, key }: StageContext, name: string): Promise<Value | null> {
  const file = keyedName(name, key);
  const files = await listFiles(tag);
  if (!files.some((asset) => asset.name === file)) {
    return null;
  }

  const directory = await temporaryDirectory();
  await downloadFiles({ tag, files: [file], directory });
  const localFile = path.join(directory, file);

  return readJson<Value>(localFile);
}

async function saved({ tag, key }: StageContext, name: string, value: unknown): Promise<void> {
  const directory = await temporaryDirectory();
  const file = path.join(directory, keyedName(name, key));
  await writeJson(file, value);
  await uploadFiles({ tag, files: [file] });
}

/** Lấy lại kết quả lượt trước, chưa có thì làm rồi cất. */
async function reused<Value>(context: StageContext, name: string, make: () => Promise<Value>): Promise<Value> {
  const previous = await restored<Value>(context, name);
  if (previous !== null) {
    return previous;
  }

  const value = await make();
  await saved(context, name, value);

  return value;
}

async function requiredPlan(context: StageContext): Promise<VoicePlan> {
  const plan = await restored<VoicePlan>(context, DESK_FILE.plan);
  if (!plan) {
    throw new Error("Thiếu kế hoạch thu giọng.");
  }

  return plan;
}

function narrationOf({ clips }: VoicePlan): string {
  const texts = clips.filter(isSpeechClip).map(({ text }) => text);

  return texts.join("\n");
}

async function setOutputs(outputs: Record<string, string>): Promise<void> {
  const file = process.env.GITHUB_OUTPUT;
  const lines = Object.entries(outputs).map(([name, value]) => `${name}=${value}\n`).join("");
  if (file) {
    await appendFile(file, lines);
  }
}

/** File trung gian của kịch bản cũ và lỗi của lượt cũ. */
function isLeftover(name: string, key: string): boolean {
  const fileKey = KEYED_FILE.exec(name)?.[1];

  return FAILURE_FILE.test(name) || (fileKey !== undefined && fileKey !== key);
}

function clockOf(seconds: number): string {
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const rest = Math.floor(seconds % SECONDS_PER_MINUTE);

  const paddedSeconds = String(rest).padStart(CLOCK_DIGITS, "0");
  const clock = `${minutes}:${paddedSeconds}`;

  return clock;
}

/**
 * Nhận việc, phiên âm tên và chia khúc thu giọng.
 * @param context - nơi nhận việc và release
 */
export async function claimStage(context: StageContext): Promise<void> {
  const { desk, tag } = context;
  const claimed = await desk.claim();
  if (!claimed) {
    console.log("Video không còn chờ dựng, thôi.");
    await setOutputs({ co_viec: "false" });

    return;
  }

  const { content, key } = claimed;
  await setOutputs({ co_viec: "true", khoa: key, tag });
  await ensureDraftRelease(tag);
  await removeFiles(tag, (name) => isLeftover(name, key));
  await desk.report({ stage: DETECTIVE_STAGE.plan, state: STEP_STATE.run });
  const { clips } = await reused<VoicePlan>({ ...context, key }, DESK_FILE.plan, async () => {
    // Kịch bản sai khuôn thì dừng trước khi tốn lượt AI.
    buildVoicePlan(content, {});
    const names = await pronounceNames(textProvider(), content);

    return buildVoicePlan(content, names);
  });
  const spokenClips = clips.filter(isSpeechClip).length;
  const note = `${spokenClips} khúc cần thu`;
  await desk.report({ stage: DETECTIVE_STAGE.plan, state: STEP_STATE.done, note });
  await desk.report({ stage: DETECTIVE_STAGE.voice, state: STEP_STATE.run });
}

/**
 * Chấm giọng ngay sau khi ghép, trước khi tốn công chia cảnh và vẽ.
 * @param context - nơi ghi tiến độ
 * @throws Error khi lời kể quá ngắn hoặc có khoảng câm dài
 */
export async function voiceCheckStage({ desk }: StageContext): Promise<void> {
  const measure = await measureVoice(workFile("giong.flac"));
  const problems = voiceProblems(measure);
  if (problems.length > 0) {
    throw new Error(`${problems.join(" ")} Sửa kịch bản rồi duyệt lại.`);
  }

  const duration = clockOf(measure.audioSeconds);
  const note = `Lời kể dài ${duration}`;
  await desk.report({ stage: DETECTIVE_STAGE.voice, state: STEP_STATE.done, note });
  await desk.report({ stage: DETECTIVE_STAGE.scenes, state: STEP_STATE.run });
}

/**
 * Đặt dàn vai và chia cảnh; phần nào xong được cất ngay cả khi phần khác hỏng.
 * @param context - release và khoá của tập
 */
export async function scenesStage(context: StageContext): Promise<void> {
  const plan = await requiredPlan(context);
  const ai = textProvider();
  const cast = await reused<Cast>(context, DESK_FILE.cast, () => {
    const narration = narrationOf(plan);

    return designCast(ai, narration);
  });
  const parts = await restored<SceneParts>(context, DESK_FILE.sceneParts) ?? {};
  const doneBefore = Object.keys(parts).length;
  const subtitleFile = workFile("phu-de.ass");
  const subtitles = await readFile(subtitleFile, TEXT_ENCODING);
  const captions = readCaptions(subtitles);

  try {
    const scenes = await directScenes({ ai, captions, cast, parts });
    const castFile = workFile("vai.json");
    const scenesFile = workFile("canh.json");

    await writeJson(castFile, cast);
    await writeJson(scenesFile, scenes);
    console.log(`${scenes.length} cảnh cho ${captions.length} dòng phụ đề`);
  } finally {
    if (Object.keys(parts).length > doneBefore) {
      await saved(context, DESK_FILE.sceneParts, parts);
    }
  }
}

/**
 * Báo đã có cảnh, chuyển sang vẽ.
 * @param context - nơi ghi tiến độ
 */
export async function drawStage({ desk }: StageContext): Promise<void> {
  await desk.report({ stage: DETECTIVE_STAGE.scenes, state: STEP_STATE.done });
  await desk.report({ stage: DETECTIVE_STAGE.video, state: STEP_STATE.run });
}

const sectionMarks = ({ moc }: EpisodeMarks): SectionMark[] => moc.flatMap((mark) => ("doan" in mark ? [{ section: mark.doan, start: mark.a }] : []));

/**
 * Viết tiêu đề, mô tả, thẻ và chữ ảnh bìa ra `chu.json` cho bộ vẽ bìa.
 * @param context - release và khoá của tập
 */
export async function copyStage(context: StageContext): Promise<void> {
  const plan = await requiredPlan(context);
  const cast = await restored<Cast>(context, DESK_FILE.cast);
  if (!cast) {
    throw new Error("Thiếu dàn vai.");
  }

  const marksFile = workFile(DESK_FILE.marks);
  const episode = await readJson<EpisodeMarks>(marksFile);
  const marks = sectionMarks(episode);
  // Bản cất tên "chu" ở các tập cũ theo khuôn bìa hai người, không dùng lại được.
  const copy = await reused<EpisodeCopy>(context, "chu-ap-phich", () => {
    const ai = textProvider();
    const script = narrationOf(plan);
    const { headings } = plan;

    return writeCopy({ ai, script, headings, marks, cast });
  });
  const copyFile = workFile(DESK_FILE.copy);
  await writeJson(copyFile, copy);
}

/** Bỏ phần vẽ hỏng để lượt sau vẽ lại; giọng đã thu thì giữ. */
async function discardDrawing({ tag, key }: StageContext, hasBlackFrames: boolean): Promise<void> {
  const discarded = hasBlackFrames ? ["hinh", "tieng", "du-lieu", "phan-canh"] : ["hinh", "tieng"];
  await removeFiles(tag, (name) => discarded.some((part) => name.startsWith(`${part}-${key}`)));
}

/** Tải bản cuối lên và trả mã asset của từng file. */
async function uploadFinals(tag: string) {
  const finals = [VIDEO_FILE, THUMBNAIL_FILE];
  const paths = finals.map(workFile);
  await uploadFiles({ tag, files: paths });
  const files = await listFiles(tag);
  const idOf = (name: string) => {
    const file = files.find((asset) => asset.name === name);
    if (!file) {
      throw new Error(`Không thấy ${name} trên release sau khi tải lên.`);
    }

    return file.id;
  };

  const videoId = idOf(VIDEO_FILE);
  const thumbnailId = idOf(THUMBNAIL_FILE);

  return { [VIDEO_FILE]: videoId, [THUMBNAIL_FILE]: thumbnailId } as const;
}

/**
 * Tự kiểm video, tải bản cuối lên rồi đưa vào chờ duyệt. Không đăng.
 * @param context - nơi ghi kết quả, release và khoá
 * @throws Error khi video không đạt, hoặc chữ đã đổi trong lúc dựng
 */
export async function reviewStage(context: StageContext): Promise<void> {
  const { desk, tag, key } = context;
  const marksFile = workFile(DESK_FILE.marks);
  const copyFile = workFile(DESK_FILE.copy);
  const videoFile = workFile(VIDEO_FILE);
  const episode = await readJson<EpisodeMarks>(marksFile);
  const copy = await readJson<EpisodeCopy>(copyFile);
  const measure = await measureVideo(videoFile, episode.het);
  console.log("Số đo:", JSON.stringify(measure));
  const problems = machineProblems(measure);
  if (problems.length > 0) {
    const hasBlackFrames = problems.some((problem) => problem.includes("khung đen"));
    await discardDrawing(context, hasBlackFrames);
    throw new Error(problems.join(" "));
  }

  // Chữ đổi giữa chừng thì dừng trước khi thay bản cuối trên release.
  await desk.confirm(key);
  const assets = await uploadFinals(tag);
  const description = describeEpisode(copy, sectionMarks(episode));
  const warnings = episode.nghe.map(({ id, a, loi }) => `Khúc ${id} ở ${clockOf(a)} nên nghe lại (${loi})`);
  const { tieuDe: title, the: tags } = copy;
  await desk.finish({ key, durationSec: Math.round(measure.videoSeconds), assets, warnings, copy: { title, description, tags } });
  // Video đã vào chờ duyệt; dọn file tạm hỏng thì lượt vẫn là xong.
  await removeFiles(tag, (name) => MEDIA_PARTS.some((part) => name.startsWith(`${part}-${key}`)))
    .catch(() => console.warn("Chưa dọn hết file tạm trên release."));
}

type JobResults = Readonly<Record<string, { result: string }>>;

const JOB_NAMES: Readonly<Record<string, string>> = { [PLAN_JOB]: "Lập kế hoạch", giong: "Thu giọng", canh: "Chia cảnh", hinh: "Vẽ hình", tieng: "Trộn tiếng", xong: "Ghép và tự kiểm" };

/** Lý do do chính bước hỏng để lại trên release; null khi máy chết trước lúc ghi. */
async function reportedFailure({ tag, runId }: StageContext): Promise<FailureReport | null> {
  const files = await listFiles(tag);
  const report = files.find(({ name }) => name.startsWith(`loi-${runId}-`));
  if (!report) {
    return null;
  }

  const directory = await temporaryDirectory();
  await downloadFiles({ tag, files: [report.name], directory });
  const reportFile = path.join(directory, report.name);
  const text = await readFile(reportFile, TEXT_ENCODING);
  const [step, ...reason] = text.split("\n");

  const message = reason.join("\n").trim();

  return { step, reason: message };
}

function failureOfJobs(jobs: JobResults): FailureReport {
  const failedResults: readonly string[] = Object.values(JOB_RESULT);
  const broken = Object.entries(jobs).find(([, { result }]) => failedResults.includes(result));
  const [name, { result }] = broken ?? ["", { result: JOB_RESULT.failure }];
  const reason = result === JOB_RESULT.cancelled ? "lượt chạy bị huỷ hoặc quá giờ." : "máy dừng giữa chừng, chưa kịp ghi lý do.";

  return { step: JOB_NAMES[name] ?? "Dựng video", reason };
}

async function tryRetry({ desk, videoId }: StageContext, failure: FailureReport): Promise<boolean> {
  const { LAN: attempt, HUY } = process.env;
  const { step } = failure;
  if (!canRetry({ attempt, step, isCancelled: Boolean(HUY) }) || !(await desk.release())) {
    return false;
  }

  try {
    await startSecondAttempt(videoId);
    console.log(`Lượt đầu hỏng ở bước ${step}, đã gọi lượt hai.`);
  } catch (error) {
    console.error("Không gọi được lượt hai:", error);
    if (await desk.failUnclaimed(failure)) {
      await desk.announceFailure();
    }
  }

  return true;
}

/**
 * Lượt đầu hỏng thì gọi lượt hai; không gọi được hoặc đã là lượt hai thì báo hỏng lên web.
 * Gồm cả máy bị huỷ hoặc chết trước lúc nhận việc.
 * @param context - nơi ghi kết quả
 */
export async function failureStage(context: StageContext): Promise<void> {
  const { desk } = context;
  const jobs = JSON.parse(process.env.NEEDS ?? "{}") as JobResults;
  const reported = await reportedFailure(context).catch((error: unknown) => {
    // Không đọc được file lỗi vẫn phải báo hỏng lên web, bằng lý do suy từ kết quả các máy.
    console.error("Không đọc được file lỗi của lượt:", error);

    return null;
  });
  const failure = reported ?? failureOfJobs(jobs);
  if (await tryRetry(context, failure)) {
    return;
  }

  // Hai câu này loại trừ nhau theo trạng thái video: đang dựng, hoặc còn chờ vì máy chết trước lúc nhận.
  await desk.fail(failure);
  if (jobs[PLAN_JOB]?.result !== "success") {
    await desk.failUnclaimed(failure);
  }

  await desk.announceFailure();
}

interface Stage {
  label: string;
  run: (context: StageContext) => Promise<void>;
}

/** Các bước gọi được từ workflow, kèm tên hiện cho chủ kênh. */
export const STAGES: Readonly<Record<string, Stage>> = {
  "nhan-viec": { label: "Lập kế hoạch", run: claimStage },
  "kiem-giong": { label: FINAL_STEP.voiceCheck, run: voiceCheckStage },
  "chia-canh": { label: "Chia cảnh", run: scenesStage },
  "bat-dau-ve": { label: "Chia cảnh", run: drawStage },
  "viet-chu": { label: "Viết tiêu đề và mô tả", run: copyStage },
  "dua-len": { label: "Tự kiểm video", run: reviewStage },
  "bao-hong": { label: FINAL_STEP.failure, run: failureStage },
};
