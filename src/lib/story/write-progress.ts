import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { WRITE_PROGRESS_KEY_PREFIX, WRITE_PROGRESS_PREVIEW_WORDS, WRITE_PROGRESS_THROTTLE_MS } from "./constants/write-progress.constant";
import { WriteProgressStatus } from "./enums/WriteProgressStatus.enum";
import { WriteProgressStep } from "./enums/WriteProgressStep.enum";

/** Tiến độ một lượt viết chương, lưu dạng JSON trong `app_settings`. */
export interface WriteProgress {
  /** Chương đang viết. */
  chapterId: number;
  /** Lệnh GitHub Actions đã khởi động lượt viết, null khi chạy ngoài lệnh. */
  command: string | null;
  /** Đường dẫn run GitHub Actions, null khi không chạy trên Actions. */
  runUrl: string | null;
  /** Lúc lượt viết bắt đầu, ISO. */
  startedAt: string;
  /** Bước hiện tại. */
  step: WriteProgressStep;
  /** Phần Writer đang viết, null ngoài bước Writer. */
  partIndex: number | null;
  /** Số phần Writer tối đa, null ngoài bước Writer. */
  partTotal: number | null;
  /** Điểm Script Doctor từng vòng đã chấm. */
  doctorScores: number[];
  /** Số từ bản nháp hiện tại. */
  words: number;
  /** Những từ cuối của bản nháp. */
  preview: string;
  /** Lần cập nhật cuối, ISO. */
  updatedAt: string;
  /** Trạng thái lượt viết. */
  status: WriteProgressStatus;
  /** Việc đang làm chi tiết trong bước (vd "Doctor vòng 1 – sửa hồi 3"), null khi không có. */
  detail: string | null;
  /** Lý do khi thất bại hoặc ghi chú khi kết thúc. */
  reason: string | null;
}

/** Phần thay đổi gộp vào tiến độ đang theo dõi. */
export type WriteProgressPatch = Partial<Pick<WriteProgress, "step" | "partIndex" | "partTotal" | "doctorScores" | "words" | "preview" | "detail">>;

/** Phụ thuộc của bộ ghi tiến độ, thay được khi kiểm thử. */
export interface WriteProgressDeps {
  /** Ghi một bản tiến độ; lỗi được bộ ghi nuốt. */
  save: (record: WriteProgress) => Promise<void>;
  /** Giờ hiện tại, mili giây. */
  now: () => number;
  /** Lệnh đang chạy, null khi không có. */
  command: () => string | null;
  /** Đường dẫn run GitHub Actions, null khi không chạy trên Actions. */
  runUrl: () => string | null;
}

/** Bộ ghi tiến độ viết chương: gộp thay đổi, ghi tối đa một lần mỗi chu kỳ cho mỗi chương, không bao giờ ném lỗi. */
export interface WriteProgressReporter {
  /** Gộp thay đổi vào tiến độ chương (bỏ qua khi chưa biết chương); ghi ngay nếu đủ chu kỳ, không thì hẹn ghi bản mới nhất khi hết chu kỳ. */
  report: (chapterId: number | undefined, patch: WriteProgressPatch) => Promise<void>;
  /** Vào phần Writer kế tiếp (đếm từ 1 trong tiến trình này) trên tổng `partTotal` phần tối đa. */
  startWriterPart: (chapterId: number | undefined, partTotal: number) => Promise<void>;
  /** Kết thúc lượt viết: ghi ngay trạng thái cuối, bỏ qua giới hạn chu kỳ. */
  settle: (chapterId: number, status: WriteProgressStatus.Done | WriteProgressStatus.Failed, reason?: string | null) => Promise<void>;
}

/** Trạng thái theo dõi của một chương trong tiến trình hiện tại. */
interface Tracked {
  /** Tiến độ mới nhất. */
  record: WriteProgress;
  /** Lần ghi gần nhất, mili giây; null khi chưa ghi. */
  lastSaved: number | null;
  /** Hẹn giờ ghi bản mới nhất, null khi không có. */
  timer: ReturnType<typeof setTimeout> | null;
  /** Số phần Writer đã bắt đầu trong tiến trình này. */
  writerParts: number;
}

/** Lấy những từ cuối của bản nháp làm đoạn xem trước. */
export function previewOf(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const tail = words.slice(-WRITE_PROGRESS_PREVIEW_WORDS);

  return tail.join(" ");
}

/** Dựng bộ ghi tiến độ trên các phụ thuộc đã cho. */
export function createWriteProgressReporter(deps: WriteProgressDeps): WriteProgressReporter {
  const tracked = new Map<number, Tracked>();

  const persist = async (item: Tracked): Promise<void> => {
    item.lastSaved = deps.now();
    item.timer = null;
    try {
      await deps.save({ ...item.record });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn("⚠ Ghi tiến độ viết lỗi:", reason);
    }
  };

  const begin = (chapterId: number): Tracked => {
    const stamp = new Date(deps.now()).toISOString();
    const record: WriteProgress = {
      chapterId, command: deps.command(), runUrl: deps.runUrl(), startedAt: stamp, step: WriteProgressStep.Writer,
      partIndex: null, partTotal: null, doctorScores: [], words: 0, preview: "", detail: null, updatedAt: stamp,
      status: WriteProgressStatus.Running, reason: null,
    };

    return { record, lastSaved: null, timer: null, writerParts: 0 };
  };

  const report = async (chapterId: number | undefined, patch: WriteProgressPatch): Promise<void> => {
    if (chapterId === undefined) {
      return;
    }

    const item = tracked.get(chapterId) ?? begin(chapterId);
    tracked.set(chapterId, item);
    const leavesWriter = patch.step !== undefined && patch.step !== WriteProgressStep.Writer;
    const cleared = leavesWriter ? { partIndex: null, partTotal: null } : {};
    item.record = { ...item.record, ...cleared, ...patch, updatedAt: new Date(deps.now()).toISOString() };
    if (item.timer) {
      return;
    }

    const nextSlot = (item.lastSaved ?? Number.NEGATIVE_INFINITY) + WRITE_PROGRESS_THROTTLE_MS;
    const wait = nextSlot - deps.now();
    if (wait <= 0) {
      await persist(item);
      return;
    }

    item.timer = setTimeout(() => void persist(item), wait);
    item.timer.unref?.();
  };

  const startWriterPart = async (chapterId: number | undefined, partTotal: number): Promise<void> => {
    if (chapterId === undefined) {
      return;
    }

    const item = tracked.get(chapterId) ?? begin(chapterId);
    item.writerParts += 1;
    tracked.set(chapterId, item);
    await report(chapterId, { step: WriteProgressStep.Writer, partIndex: item.writerParts, partTotal });
  };

  const settle: WriteProgressReporter["settle"] = async (chapterId, status, reason = null) => {
    const finished = tracked.get(chapterId);
    if (!finished) {
      return;
    }

    if (finished.timer) {
      clearTimeout(finished.timer);
    }
    tracked.delete(chapterId);
    finished.record = { ...finished.record, status, reason, detail: null, partIndex: null, partTotal: null, updatedAt: new Date(deps.now()).toISOString() };
    await persist(finished);
  };

  return { report, startWriterPart, settle };
}

/** Lệnh đang chạy, do điểm vào pipeline đặt. */
let activeCommand: string | null = null;

/** Ghi nhớ lệnh GitHub Actions đang chạy để gắn vào tiến độ. */
export function setWriteProgressCommand(command: string | null): void {
  activeCommand = command;
}

/** Đường dẫn run hiện tại từ biến môi trường GitHub Actions, null khi thiếu biến nào đó. */
function currentRunUrl(): string | null {
  const server = process.env.GITHUB_SERVER_URL;
  const repository = process.env.GITHUB_REPOSITORY;
  const runId = process.env.GITHUB_RUN_ID;
  const onActions = Boolean(server && repository && runId);
  if (!onActions) {
    return null;
  }

  return `${server}/${repository}/actions/runs/${runId}`;
}

/** Khoá `app_settings` của tiến độ một chương. */
export function writeProgressKey(chapterId: number): string {
  return `${WRITE_PROGRESS_KEY_PREFIX}${chapterId}`;
}

/** Ghi (upsert) tiến độ vào `app_settings`. */
async function saveToDatabase(record: WriteProgress): Promise<void> {
  const key = writeProgressKey(record.chapterId);
  await db().insert(appSettings).values({ key, value: record }).onConflictDoUpdate({ target: appSettings.key, set: { value: record, updatedAt: new Date() } });
}

/** Bộ ghi dùng chung của tiến trình, ghi vào DB thật. */
const reporter = createWriteProgressReporter({ save: saveToDatabase, now: Date.now, command: () => activeCommand, runUrl: currentRunUrl });

/** Báo tiến độ viết chương; lỗi ghi không bao giờ làm hỏng lượt viết. */
export const reportWriteProgress = reporter.report;

/** Vào phần Writer kế tiếp của chương. */
export const startWriterProgress = reporter.startWriterPart;

/** Đánh dấu lượt viết chương đã xong hoặc lỗi. */
export const settleWriteProgress = reporter.settle;
