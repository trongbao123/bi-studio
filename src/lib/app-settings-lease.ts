import { sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";

/** Một lượt xin giữ chỗ trên bảng `app_settings`. */
export interface LeaseClaim {
  /** Khoá giữ chỗ. */
  key: string;
  /** Giữ bấy nhiêu mili giây; quá hạn thì người khác lấy được. */
  leaseMs: number;
  /** Bây giờ. */
  now: Date;
}

/**
 * Giữ chỗ nếu chưa ai giữ hoặc lượt giữ cũ đã quá hạn; một câu SQL nên hai bên không cùng lấy được.
 * @param claim - khoá, hạn giữ và thời điểm
 * @returns true nếu giữ được
 */
export async function claimSettingLease({ key, leaseMs, now }: LeaseClaim): Promise<boolean> {
  const staleBefore = new Date(now.getTime() - leaseMs);
  const claimStamp = { claimedAt: now.toISOString() };
  const claimed = await db().insert(appSettings)
    .values({ key, value: claimStamp, updatedAt: now })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: claimStamp, updatedAt: now },
      setWhere: sql`${appSettings.updatedAt} < ${staleBefore.toISOString()}`,
    })
    .returning({ key: appSettings.key });

  return claimed.length > 0;
}
