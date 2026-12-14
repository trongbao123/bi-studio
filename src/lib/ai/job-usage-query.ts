import { gte } from "drizzle-orm";
import { db } from "@/db";
import { aiJobUsage } from "@/db/schema";
import { jobUsageSummary, vnDay, type JobUsageSummary } from "./job-usage";

const MS_PER_DAY = 86_400_000;

export type JobUsageResult = { ok: boolean; summary: JobUsageSummary[] };

/** Thống kê theo việc trong `days` ngày gần nhất (giờ VN). DB lỗi hoặc chưa cấu hình thì `ok: false` — trang vẫn dựng được. */
export async function loadJobUsage(days: number, now = new Date()): Promise<JobUsageResult> {
  if (!process.env.DATABASE_URL) return { ok: false, summary: [] };
  const firstDay = vnDay(new Date(now.getTime() - (days - 1) * MS_PER_DAY));
  try {
    const rows = await db().select().from(aiJobUsage).where(gte(aiJobUsage.day, firstDay));
    return { ok: true, summary: jobUsageSummary(rows, days, now) };
  } catch (error) {
    console.warn("Không đọc được thống kê việc AI:", error);
    return { ok: false, summary: [] };
  }
}
