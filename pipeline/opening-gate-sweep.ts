// Sweep chấm bù cổng mở đầu/kịch bản (LIFE-OPENING-GATE AC-3) — tách khỏi daily.ts để file đó không vượt
// ngưỡng dòng; chạy ĐẦU mỗi lượt runDaily, trước khi viết chương mới.
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series } from "@/db/schema";
import { QuotaExhaustedError } from "@/lib/ai";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import { saveWritableChapter } from "@/lib/story/life-elder-hold";
import { isLifeStory } from "@/lib/story/life";
import { markOpeningGateNotifiedStuck, regradeOpeningGate, unnotifiedUnresolvedOpeningGate } from "@/lib/story/service";

/**
 * Chương "draft" bị đánh dấu "pending" (LIFE-OPENING-GATE AC-3: viết trên Vercel, bỏ qua chấm vì giới hạn 300s)
 * — chấm bù NGAY ở lượt daily (GitHub Actions, ngoài Vercel) này, TRƯỚC khi chương được coi là đủ điều kiện tự
 * duyệt/dựng (không chương "draft" nào ở trạng thái "pending" sống sót qua một lượt daily).
 */
export async function regradeOpeningGateBacklog(): Promise<void> {
  const pending = await db()
    .select({ id: chapters.id, number: chapters.number, title: chapters.title, openingGate: chapters.openingGate })
    .from(chapters)
    .where(and(eq(chapters.status, "draft"), sql`${chapters.openingGate}->>'status' = 'pending'`));
  for (const c of pending) {
    // Review round 1 (minor): cô lập lỗi TỪNG chương — 1 chương hỏng (hết quota, dossier thiếu…) không được
    // chặn các chương sau trong sweep, và không được biến thành "Job tự động có lỗi" (daily.ts chỉ cảnh báo).
    try {
      const regraded = await regradeOpeningGate(c.id);
      if (regraded.blocked) await notify(`⚠️ Chương ${c.number} — ${escapeHtml(c.title)}: chấm bù mở đầu/kịch bản TRƯỢT — giữ lại, chờ đạo hữu duyệt tay 👉 ${WEB_URL}/chapters/${c.id}`);
    } catch (e) {
      if (e instanceof QuotaExhaustedError) {
        console.warn("⚠ Hết quota giữa sweep chấm bù mở đầu/kịch bản — dừng sweep, lượt daily sau tiếp tục.");
        break;
      }
      console.warn(`⚠ Chấm bù chương ${c.number} lỗi, bỏ qua, các chương sau vẫn chấm:`, e instanceof Error ? e.message : e);
      // Review round 2 (minor): lỗi không phải quota (vd dossier thiếu) có thể LẶP LẠI mỗi lượt daily tới khi
      // chủ kênh can thiệp — báo Telegram ĐÚNG MỘT LẦN (đánh dấu notifiedStuck), không spam mỗi lần sweep chạy lại.
      if (unnotifiedUnresolvedOpeningGate([c]).length) {
        await notify(`⚠️ Chương ${c.number} — ${escapeHtml(c.title)}: chấm bù mở đầu/kịch bản LỖI (${e instanceof Error ? e.message.slice(0, 160) : String(e)}) — sẽ thử lại lượt daily sau, báo 1 lần 👉 ${WEB_URL}/chapters/${c.id}`);
        await markOpeningGateNotifiedStuck(c.id, c.openingGate);
      }
    }
  }
}

/**
 * Lệnh `doctorfix:<chương>[+…]`: đưa bản nháp chuyện đời về "chờ chấm" rồi chạy lại cổng mở đầu + vòng Script Doctor
 * (chấm → sửa toàn truyện) như lượt chấm bù, lưu bản tốt nhất và cổng mới.
 *
 * @remarks
 * Chỉ nhận chương còn `draft` — chương đã duyệt/đã dựng không bị viết đè. Hết quota thì dừng, chương chưa tới giữ nguyên cổng cũ.
 */
export async function redoLifeDoctorRounds(chapterIds: readonly number[]): Promise<void> {
  for (const chapterId of chapterIds) {
    const [source] = await db().select({ chapter: chapters, series }).from(chapters)
      .innerJoin(series, eq(series.id, chapters.seriesId)).where(eq(chapters.id, chapterId));
    const chapter = source?.chapter;
    const eligibleDraft = chapter && chapter.status === "draft" && isLifeStory(source.series);
    if (!eligibleDraft) {
      console.warn(`⚠ Bỏ qua chương #${chapterId}: chỉ sửa bản nháp chuyện đời (${chapter ? `trạng thái ${chapter.status}` : "không có chương"})`);
      continue;
    }
    await saveWritableChapter({ source: chapter, changes: { openingGate: { status: "pending", reason: null }, updatedAt: new Date() } });
    try {
      const regraded = await regradeOpeningGate(chapterId);
      if (!regraded.ran) {
        console.warn(`⚠ Chương #${chapterId}: môi trường này tắt chấm kịch bản — để "chờ chấm", lượt daily sau chấm bù.`);
        continue;
      }
      console.log(`🩺 Chương #${chapterId} ${chapter.title}: ${regraded.blocked ? "vẫn dưới ngưỡng — chờ chủ kênh duyệt" : "ĐẠT cổng kịch bản"}`);
    } catch (e) {
      if (e instanceof QuotaExhaustedError) {
        console.warn(`⚠ Hết quota ở chương #${chapterId} — dừng; lượt daily sau chấm bù chương đang chờ.`);
        return;
      }
      throw e;
    }
  }
}
