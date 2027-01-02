import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, exists, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { withReservedTransaction } from "@/db/transaction";
import { DETECTIVE_CHANNEL_KEY, DETECTIVE_GENRE } from "@/lib/detective/detective-story";
import type { NodeId, StepState } from "@/lib/flow/model";
import { ChapterStatus } from "@/lib/story/enums/ChapterStatus.enum";
import { ChapterUploadStatus } from "@/lib/story/enums/ChapterUploadStatus.enum";
import { ChapterVideoStatus } from "@/lib/story/enums/ChapterVideoStatus.enum";
import { detectiveVideoRow, type DetectiveManifest } from "../detective-import";
import { DETECTIVE_STAGE, STEP_STATE, TEXT_ENCODING } from "./detective.constant";
import { downloadFiles, episodeKey, episodeTag, uploadFiles } from "./episode-files";
import { NoticeKind } from "./NoticeKind.enum";
import { announceOwner } from "./owner-notice";

const RETRY_HINT = "Bấm Bỏ duyệt rồi Duyệt lại chương để chạy tiếp từ bước này.";
const ERROR_LIMIT_CHARS = 900;
const TRIAL_SCRIPT = "kich-ban.txt";
const TRIAL_RESULT = "ket-qua.json";
const TRIAL_DIRECTORY_PREFIX = "thu-";

/** Bước của bộ dựng trinh thám. */
export type DetectiveStage = (typeof DETECTIVE_STAGE)[keyof typeof DETECTIVE_STAGE];

const STAGE_NODES: Record<DetectiveStage, NodeId> = { plan: "agent", voice: "tts", scenes: "images", video: "video" };

/** Lượt chạy đang giữ video. */
export interface RunIdentity {
  /** Video trong DB. */
  videoId: number;
  /** Link lượt chạy GitHub Actions, duy nhất cho mỗi lượt. */
  runUrl: string;
}

/** Tiến độ một bước. */
export interface StageReport {
  /** Bước. */
  stage: DetectiveStage;
  /** Trạng thái mới. */
  state: StepState;
  /** Ghi chú cho nhật ký trên web. */
  note?: string;
}

/** Lý do hỏng. */
export interface FailureReport {
  /** Tên bước, viết cho chủ kênh đọc. */
  step: string;
  /** Lý do. */
  reason: string;
}

/** Việc vừa nhận. */
export interface ClaimedVideo {
  /** Tiêu đề chương. */
  title: string;
  /** Kịch bản đã duyệt. */
  content: string;
  /** Khoá nội dung. */
  key: string;
}

/** Tập đã dựng và tự kiểm xong. */
export interface FinishedEpisode {
  /** Khoá nội dung lúc nhận việc. */
  key: string;
  /** Độ dài, giây. */
  durationSec: number;
  /** Mã asset của bản dài và ảnh bìa. */
  assets: Parameters<typeof detectiveVideoRow>[0]["assets"];
  /** Tiêu đề, mô tả, thẻ. */
  copy: Pick<DetectiveManifest, "title" | "description" | "tags">;
  /** Chỗ nên nghe hoặc xem lại, không chặn duyệt. */
  warnings: string[];
}

/** Nơi nhận việc và ghi kết quả: DB khi chạy thật, release nháp khi chạy thử. */
export interface EpisodeDesk {
  /** Nhận việc; null là không còn việc cho lượt này. */
  claim: () => Promise<ClaimedVideo | null>;
  /** Ghi tiến độ. */
  report: (report: StageReport) => Promise<void>;
  /** Báo hỏng sau khi đã nhận việc. */
  fail: (failure: FailureReport) => Promise<boolean>;
  /** Báo hỏng khi chưa nhận được việc. */
  failUnclaimed: (failure: FailureReport) => Promise<boolean>;
  /** Nhắn chủ kênh khi video đang hỏng vì đúng lượt chạy này. */
  announceFailure: () => Promise<void>;
  /** Trả video về hàng chờ cho lượt hai; false là video không còn thuộc lượt này. */
  release: () => Promise<boolean>;
  /** Ném lỗi nếu chữ đã đổi, chương bị rút duyệt hoặc lượt khác đã nhận. */
  confirm: (key: string) => Promise<void>;
  /** Đưa tập lên chờ duyệt. */
  finish: (episode: FinishedEpisode) => Promise<void>;
}

const now = () => new Date().toISOString();
const ownedRun = ({ videoId, runUrl }: RunIdentity) => and(eq(videos.id, videoId), eq(videos.runUrl, runUrl), eq(videos.status, ChapterVideoStatus.Rendering));

/** Chương của video thuộc kênh trinh thám, kèm điều kiện thêm nếu có. */
function detectiveChapter(extra?: SQL) {
  const isDetective = or(eq(series.channel, DETECTIVE_CHANNEL_KEY), eq(series.genre, DETECTIVE_GENRE));
  const chapter = db().select({ id: chapters.id }).from(chapters).innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(chapters.id, videos.chapterId), isDetective, extra));

  return exists(chapter);
}

const notOnYoutube = () => and(isNull(videos.youtubeVideoId), ne(videos.uploadStatus, ChapterUploadStatus.Uploading));

/**
 * Nhận việc bằng một câu UPDATE nên hai lượt không cùng nhận được.
 * @param run - video và lượt chạy
 * @returns kịch bản và khoá nội dung; null khi video không còn chờ dựng
 */
export async function claimVideo({ videoId, runUrl }: RunIdentity): Promise<ClaimedVideo | null> {
  const isApproved = eq(chapters.status, ChapterStatus.Approved);
  const claimed = await db().update(videos)
    .set({ status: ChapterVideoStatus.Rendering, runUrl, error: null, progress: { steps: { i2v: { state: "skip", log: [] } } }, updatedAt: new Date() })
    .where(and(eq(videos.id, videoId), inArray(videos.status, [ChapterVideoStatus.Queued, ChapterVideoStatus.Rendering]), notOnYoutube(), detectiveChapter(isApproved)))
    .returning({ chapterId: videos.chapterId });
  if (claimed.length === 0) {
    return null;
  }

  const [{ title, content }] = await db().select({ title: chapters.title, content: chapters.content }).from(chapters).where(eq(chapters.id, claimed[0].chapterId));
  const script = content ?? "";

  return { title, content: script, key: episodeKey(script) };
}

/**
 * Ghi trạng thái đúng một bước, giữ nguyên các bước khác.
 * @param report - lượt chạy, bước, trạng thái và ghi chú
 */
export async function reportStage({ videoId, runUrl, stage, state, note = "" }: RunIdentity & StageReport): Promise<void> {
  const node = STAGE_NODES[stage];
  const at = now();
  const finished = state === STEP_STATE.run ? {} : { finishedAt: at };
  const patch = JSON.stringify({ state, ...finished });
  const started = JSON.stringify({ startedAt: at, log: [] });
  const entries = note ? [{ at, text: note }] : [];
  const entry = JSON.stringify(entries);
  const current = sql`${started}::jsonb || coalesce(${videos.progress}->'steps'->${node}, '{}'::jsonb)`;
  const updated = sql`(${current}) || ${patch}::jsonb || jsonb_build_object('log', ((${current})->'log') || ${entry}::jsonb)`;
  const progress = sql`jsonb_set(${videos.progress}, array['steps', ${node}]::text[], ${updated})`;
  await db().update(videos).set({ progress, updatedAt: new Date() }).where(ownedRun({ videoId, runUrl }));
}

function failureText({ step, reason }: FailureReport) {
  const shortened = reason.slice(0, ERROR_LIMIT_CHARS);
  const message = `${step}: ${shortened} ${RETRY_HINT}`;

  return message;
}

/** Bước đang chạy chuyển sang lỗi; bước đã xong giữ nguyên. */
function failedProgress(reason: string): SQL {
  const patch = JSON.stringify({ state: STEP_STATE.error, error: reason, finishedAt: now() });

  return sql`jsonb_set(${videos.progress}, '{steps}', coalesce((
    select jsonb_object_agg(step.key, case when step.value->>'state' = 'run' then step.value || ${patch}::jsonb else step.value end)
    from jsonb_each(${videos.progress}->'steps') as step), '{}'::jsonb))`;
}

/**
 * Báo hỏng cho lượt đang giữ video.
 * @param report - lượt chạy, bước và lý do
 * @returns false khi không ghi được hàng nào
 */
export async function failVideo({ videoId, runUrl, ...failure }: RunIdentity & FailureReport): Promise<boolean> {
  const error = failureText(failure);
  const progress = failedProgress(error);
  const failed = await db().update(videos)
    .set({ status: ChapterVideoStatus.Failed, error, progress, updatedAt: new Date() })
    .where(ownedRun({ videoId, runUrl }))
    .returning({ id: videos.id });

  return failed.length > 0;
}

/**
 * Báo hỏng khi lượt chạy chết trước lúc nhận việc, vd không cài được gói.
 * @param report - video, bước và lý do
 * @returns false khi video không còn chờ nhận
 */
export async function failUnclaimedVideo({ videoId, ...failure }: Pick<RunIdentity, "videoId"> & FailureReport): Promise<boolean> {
  const isWaiting = and(eq(videos.id, videoId), eq(videos.status, ChapterVideoStatus.Queued), notOnYoutube(), detectiveChapter());
  const error = failureText(failure);
  const failed = await db().update(videos)
    .set({ status: ChapterVideoStatus.Failed, error, updatedAt: new Date() })
    .where(isWaiting)
    .returning({ id: videos.id });

  return failed.length > 0;
}

async function announceRunFailure({ videoId, runUrl }: RunIdentity): Promise<void> {
  const found = await db().select({ status: videos.status, runUrl: videos.runUrl, title: chapters.title })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(eq(videos.id, videoId));
  const video = found.at(0);
  const failedStatus: string = ChapterVideoStatus.Failed;
  const isThisRunFailed = video?.status === failedStatus && video.runUrl === runUrl;

  if (video && isThisRunFailed) {
    await announceOwner({ kind: NoticeKind.Failed, videoId, title: video.title });
  }
}

/**
 * Trả video của lượt vừa hỏng về hàng chờ để lượt hai nhận. Giữ lý do hỏng trên web tới khi lượt hai nhận việc.
 * @param run - video và lượt chạy vừa hỏng
 * @returns false khi video thuộc lượt khác, đã xong hoặc đã lên YouTube
 */
export async function releaseVideo({ videoId, runUrl }: RunIdentity): Promise<boolean> {
  const isMine = and(eq(videos.runUrl, runUrl), inArray(videos.status, [ChapterVideoStatus.Rendering, ChapterVideoStatus.Failed]));
  const isReleasable = or(eq(videos.status, ChapterVideoStatus.Queued), isMine);
  const released = await db().update(videos)
    .set({ status: ChapterVideoStatus.Queued, updatedAt: new Date() })
    .where(and(eq(videos.id, videoId), isReleasable, notOnYoutube(), detectiveChapter()))
    .returning({ id: videos.id });

  return released.length > 0;
}

type EpisodeCheck =RunIdentity & Pick<FinishedEpisode, "key">;

/** Khoá hàng rồi kiểm lượt chạy, chữ và trạng thái duyệt; trả nội dung chương để ghi tiếp. */
async function requireCurrent({ videoId, runUrl, key }: EpisodeCheck, connection: ReturnType<typeof db>) {
  const [row] = await connection.select({ chapterId: chapters.id, content: chapters.content, status: chapters.status })
    .from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).where(ownedRun({ videoId, runUrl })).for("update");
  if (!row) {
    throw new Error("Video không còn thuộc lượt chạy này.");
  }

  const { chapterId, content, status } = row;
  const script = content ?? "";
  if (episodeKey(script) !== key) {
    throw new Error("Kịch bản: chữ đã đổi trong lúc dựng.");
  }

  if (status !== ChapterStatus.Approved) {
    throw new Error("Chương đã bị bỏ duyệt trong lúc dựng.");
  }

  return { chapterId, content: script };
}

/**
 * Đưa video lên chờ chủ kênh duyệt. Không đăng.
 * @param request - lượt chạy và tập đã dựng
 * @throws Error khi lượt khác đã nhận, chữ đã đổi hoặc chương bị bỏ duyệt
 */
export async function finishVideo({ videoId, runUrl, episode }: RunIdentity & { episode: FinishedEpisode }): Promise<void> {
  const { key, copy, durationSec, assets, warnings } = episode;
  await withReservedTransaction(async (connection) => {
    const { chapterId, content } = await requireCurrent({ videoId, runUrl, key }, connection);
    const manifest = { ...copy, durationSec, content, outline: copy.title, release: episodeTag(String(videoId)) };
    const { status, meta, qc } = detectiveVideoRow({ manifest, assets, chapterId });
    const at = now();
    const warning = warnings.length > 0 ? { warning: warnings.join("\n") } : {};
    const videoStep = JSON.stringify({ state: STEP_STATE.done, finishedAt: at, ...warning });
    const progress = sql`jsonb_set(${videos.progress}, '{steps,video}', '{"log":[]}'::jsonb || coalesce(${videos.progress}->'steps'->'video', '{}'::jsonb) || ${videoStep}::jsonb)`;
    await connection.update(videos).set({ status, meta, qc, durationSec, assets, progress, error: null, updatedAt: new Date() }).where(eq(videos.id, videoId));
  });
}

/**
 * Nơi ghi khi chạy thật: hàng videos trong DB.
 * @param run - video và lượt chạy
 * @returns các thao tác gắn với lượt này
 */
export function databaseDesk(run: RunIdentity): EpisodeDesk {
  const desk: EpisodeDesk = {
    claim: () => claimVideo(run),
    report: (report) => reportStage({ ...run, ...report }),
    fail: (failure) => failVideo({ ...run, ...failure }),
    failUnclaimed: (failure) => failUnclaimedVideo({ videoId: run.videoId, ...failure }),
    release: () => releaseVideo(run),
    confirm: async (key) => {
      await withReservedTransaction((connection) => requireCurrent({ ...run, key }, connection));
    },
    finish: async (episode) => {
      await finishVideo({ ...run, episode });
      await announceOwner({ kind: NoticeKind.Finished, videoId: run.videoId, title: episode.copy.title });
    },
    announceFailure: () => announceRunFailure(run),
  };

  return desk;
}

/** Nội dung file kết quả của lượt chạy thử. */
interface TrialResult extends Partial<FinishedEpisode> {
  /** Trạng thái mà chạy thật sẽ ghi vào DB. */
  status: ChapterVideoStatus;
  /** Lý do hỏng. */
  error?: string;
}

const trialDirectory = () => {
  const prefix = path.join(tmpdir(), TRIAL_DIRECTORY_PREFIX);

  return mkdtemp(prefix);
};

/**
 * Nơi ghi khi chạy thử: kịch bản đọc từ release nháp, kết quả ghi về đó, không đụng bảng videos.
 * @param tag - release `thu-<tên>`
 * @returns các thao tác cùng khuôn với chạy thật
 */
export function trialDesk(tag: string): EpisodeDesk {
  const readScript = async () => {
    const directory = await trialDirectory();
    await downloadFiles({ tag, files: [TRIAL_SCRIPT], directory });
    const scriptFile = path.join(directory, TRIAL_SCRIPT);

    return readFile(scriptFile, TEXT_ENCODING);
  };
  const uploadTrialResult = async (result: TrialResult) => {
    const directory = await trialDirectory();
    const file = path.join(directory, TRIAL_RESULT);
    const body = JSON.stringify(result, null, 1);
    await writeFile(file, body);
    await uploadFiles({ tag, files: [file] });
  };
  const fail = async (failure: FailureReport) => {
    const error = failureText(failure);
    await uploadTrialResult({ status: ChapterVideoStatus.Failed, error });

    return true;
  };
  const desk: EpisodeDesk = {
    claim: async () => {
      const content = await readScript();

      return { title: tag, content, key: episodeKey(content) };
    },
    report: async ({ stage, state }) => console.log(`Bước ${stage}: ${state}`),
    fail,
    failUnclaimed: fail,
    release: async () => true,
    confirm: async (key) => {
      const content = await readScript();
      if (episodeKey(content) !== key) {
        throw new Error("Kịch bản: chữ đã đổi trong lúc dựng.");
      }
    },
    finish: (episode) => uploadTrialResult({ status: ChapterVideoStatus.AwaitingApproval, ...episode }),
    announceFailure: () => Promise.resolve(),
  };

  return desk;
}
