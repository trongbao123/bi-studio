import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { NARRATORS_KEY, narratorsOf, type NarratorChoice } from "@/lib/tts/vieneu-voices";

/** Người kể VieNeu chủ kênh đã chọn cho bộ (màn flow ghi); chưa chọn / đọc lỗi → {} = dùng mặc định, không chặn render. */
export async function loadNarrators(seriesId: number): Promise<NarratorChoice> {
  try {
    const [row] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, NARRATORS_KEY));
    return narratorsOf(row?.value, seriesId);
  } catch (e) {
    console.warn("  ⚠ Không đọc được người kể đã chọn — dùng giọng mặc định:", e instanceof Error ? e.message : e);
    return {};
  }
}
