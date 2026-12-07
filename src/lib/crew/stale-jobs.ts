import { and, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs } from "@/db/schema";

/**
 * Một lượt crew chạy trong job GitHub Actions, tối đa 360 phút. Dòng `running` cũ hơn mốc này là lượt đã chết
 * (job bị huỷ/hết giờ/crash nên không kịp đóng) — 7/12/2026 có ~30 dòng như vậy làm sơ đồ Đoàn phim báo "đang làm" ảo.
 */
export const CREW_JOB_MAX_RUN_MS = 6 * 60 * 60 * 1000;

/** Mốc thời gian: lượt `running` bắt đầu trước mốc này coi như đã chết. */
export const staleRunningCutoff = (now = Date.now()) => new Date(now - CREW_JOB_MAX_RUN_MS);

/**
 * Đóng các lượt `running` quá hạn thành `skipped` (lượt bị ngắt, không phải vai làm hỏng — nên không cộng vào
 * số lỗi của vai). Trả số dòng đã đóng.
 */
export async function closeStaleCrewJobs(now = Date.now()): Promise<number> {
  const closed = await db()
    .update(crewJobs)
    .set({ status: "skipped", finishedAt: new Date(now), summary: "Lượt chạy bị ngắt (job huỷ/hết giờ) — không có kết quả" })
    .where(and(eq(crewJobs.status, "running"), lt(crewJobs.startedAt, staleRunningCutoff(now))))
    .returning({ id: crewJobs.id });
  return closed.length;
}
