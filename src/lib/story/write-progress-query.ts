import { eq, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, chapters } from "@/db/schema";
import { WRITE_PROGRESS_KEY_PREFIX, WRITE_PROGRESS_LIST_WINDOW_MS } from "./constants/write-progress.constant";
import { WriteProgressStatus } from "./enums/WriteProgressStatus.enum";
import { writeProgressKey, type WriteProgress } from "./write-progress";

/** Tiến độ kèm tiêu đề chương để hiện trong danh sách. */
export interface WriteProgressView extends WriteProgress {
  /** Tiêu đề chương, rỗng khi không tìm thấy. */
  title: string;
}

/** Giá trị JSON đọc từ DB có đúng hình dạng tối thiểu của tiến độ hay không. */
function isWriteProgress(stored: unknown): stored is WriteProgress {
  if (typeof stored !== "object" || stored === null) {
    return false;
  }

  const record = stored as Partial<WriteProgress>;

  return typeof record.chapterId === "number" && typeof record.step === "string" && typeof record.status === "string" && Array.isArray(record.doctorScores);
}

/** Đọc tiến độ của một chương; null khi chưa từng ghi. */
export async function loadWriteProgress(chapterId: number): Promise<WriteProgressView | null> {
  const [row] = await db().select({ value: appSettings.value, title: chapters.title }).from(appSettings)
    .leftJoin(chapters, eq(chapters.id, chapterId)).where(eq(appSettings.key, writeProgressKey(chapterId)));
  if (!row || !isWriteProgress(row.value)) {
    return null;
  }

  return { ...row.value, title: row.title ?? "" };
}

/** Các lượt đang viết (cập nhật trong cửa sổ gần đây), mới cập nhật nhất trước. */
export async function loadActiveWriteProgress(now = Date.now()): Promise<WriteProgressView[]> {
  const rows = await db().select({ value: appSettings.value }).from(appSettings).where(like(appSettings.key, `${WRITE_PROGRESS_KEY_PREFIX}%`));
  const since = now - WRITE_PROGRESS_LIST_WINDOW_MS;
  const records = rows.map(row => row.value).filter(isWriteProgress);
  const running = records.filter(record => record.status === WriteProgressStatus.Running && Date.parse(record.updatedAt) >= since);
  if (!running.length) {
    return [];
  }

  const runningIds = running.map(record => record.chapterId);
  const titles = await db().select({ id: chapters.id, title: chapters.title }).from(chapters).where(inArray(chapters.id, runningIds));
  const titlePairs = titles.map((row): [number, string] => [row.id, row.title]);
  const titleById = new Map(titlePairs);
  const views = running.map(record => ({ ...record, title: titleById.get(record.chapterId) ?? "" }));

  return views.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}
