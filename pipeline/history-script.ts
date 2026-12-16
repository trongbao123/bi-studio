// Viết một kịch bản lịch sử (CLI: render.ts "historyscript:<seriesId>"): đề tài kế tiếp → gom hồ sơ → viết nhiều lượt → soát sự thật.
// historyAuto (CLI: "historyauto:<seriesId>") là trọn vòng tự chạy, MỖI LƯỢT CHỈ LÀM MỘT VIỆC NẶNG theo thứ tự ưu
// tiên (daily.ts dispatch job riêng ~3 giờ/lần vì dựng tới 4,5 giờ): (a) có video đã dựng xong (ready), chưa đăng,
// VÀ đăng được ngay → chỉ hoàn tất (meta/thumbnail/đăng); (b) có video đang xếp hàng (queued) → claim + dựng (+
// hoàn tất nếu đạt); (c) kho chờ đăng đã đủ → thôi; (d) hết thì viết đề tài mới rồi xếp hàng, để lượt daily kế tiếp dựng.
import { studioAiPaused, waitForStudioAi } from "@/lib/ai/studio-pause";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { withoutRunningLegacyEdit } from "@/lib/crew/manual-edit-lease";
import { db } from "@/db";
import { chapters, videos, type Chapter, type OpeningGateState, type Series, type VideoMeta } from "@/db/schema";
import { QuotaExhaustedError } from "@/lib/ai";
import { VoiceGiveUpError, VoiceUnavailableError } from "./voice-engines-policy";
import { loadSecrets } from "@/lib/secrets";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import { FactCheckFailedError } from "@/lib/story/fact-check";
import { isHistoryStory } from "@/lib/story/history";
import { maxContinues } from "@/lib/story/prompts";
import { getChapter, getSeries, hasUnresolvedOpeningGate, notifyUnresolvedOpeningGateOnce, writeChapterStep } from "@/lib/story/service";
import { CrewRecorder, runUrl, type CrewJobCtx } from "./crew";
import { dispatchHistoryAuto } from "./history-dispatch";
import { artCreditLine, buildHistoryDescription, dedupeArtImages, historyVideoMeta, resolveThumbnailSource, thumbnailFallbackPrompt } from "./history-meta";
// Import trực tiếp từ `history-scene-store.ts` (module nhẹ, không ffmpeg/scene renderer) — KHÔNG từ
// `history-render.ts` (kéo cả graph dựng video nặng vào job daily/historyscript chỉ để lấy 1 error class).
import { HistoryScenesPendingError } from "./history-scene-store";
import { downloadReleaseAsset, ensureRelease, uploadAsset } from "./release";
import { thumbnail, type RenderAdmission } from "./render";
import { keepOrNextSlot } from "./schedule";
import type { ArtImage } from "./scene-art";
import { autoPublishEligible, publishToYoutube } from "./youtube";
import { pickChapterWithinQuota, withChapterWriteSlot } from "@/lib/ai/chapter-write-quota";

/** Ghi "ai làm gì, tới đâu" cho các vai của kênh lịch sử vào crew_jobs (spec §6) — song song với Tracker/log cũ. */
const recorder = new CrewRecorder();

/** Ảnh dùng để ghi công/thumbnail + nhạc đã dùng khi dựng một video lịch sử. */
type HistoryCredits = { images: ArtImage[]; musicFiles: string[] };

/** Lý do không soát lại chương này (không phải lịch sử / chưa có kịch bản / đã duyệt); soát được thì null. */
function recheckSkipReason(history: boolean, chapter: { content: string; status: string }): string | null {
  if (!history) return "không phải kênh lịch sử";
  if (!chapter.content.trim()) return "chưa có kịch bản";
  if (chapter.status === "approved") return "đã duyệt — bỏ duyệt trước";
  return null;
}

const SECONDS_PER_MINUTE = 60;

/** Dựng video cho một chương lịch sử đã duyệt (CLI: render.ts "historyvideo:<videoId>"). */
export async function buildHistoryVideo(videoId: number, allowAutoPublish = false, admission: RenderAdmission = {}) {
  await loadSecrets(true);
  if (admission.waitIfPaused) await waitForStudioAi();
  else if (await studioAiPaused()) return null;
  const { renderHistoryVideo, HistoryQcError } = await import("./history-render");
  const [current] = await db().select({ meta: videos.meta, chapterId: videos.chapterId }).from(videos).where(eq(videos.id, videoId));
  if (!current) throw new Error(`Không có video #${videoId}`);
  if (current.meta?.compilation) {
    await (await import("./compile")).holdCompilationForRework(videoId);
    return null;
  }
  const getVideoSeries = async () => getSeries((await getChapter(current.chapterId)).seriesId);
  if (current.meta?.historyFinishPending) {
    await finishHistoryVideo({ videoId, series: await getVideoSeries(), allowAutoPublish });
    return null;
  }
  if (current.meta?.qcReturn?.note && await (await import("./manual-render")).runOwnerReturn(videoId, current.meta.qcReturn.sourceAssetId)) return null;
  if (!(await claimHistoryVideo(videoId))) return null;
  try {
    const made = await renderHistoryVideo(videoId);
    console.log(`✔ Video #${videoId}: ${made.file} (${made.seconds.toFixed(0)} giây)`);
    if (made.credits) console.log(made.credits);
    await finishHistoryVideo({ videoId, series: await getVideoSeries(), allowAutoPublish });
    await notify(`🎞 <b>Video lịch sử #${videoId} đã dựng xong</b> — ${Math.round(made.seconds / SECONDS_PER_MINUTE)} phút
👉 ${WEB_URL}/videos/${videoId}`);
    return made;
  } catch (e) {
    if (!(e instanceof HistoryQcError)) throw e;
    console.log(`⚠ Video #${videoId} chưa đạt kiểm tra, KHÔNG đăng:`);
    for (const problem of e.problems) console.log(`  • ${problem}`);
    await notify(`⚠️ Video #${videoId} (kênh lịch sử) chưa đạt kiểm tra:\n${e.problems.slice(0, 5).join("\n")}`);
    return null;
  }
}

/** `factcheck:` nhận id chương ("123") hoặc "<id bộ>/<số đề tài>" ("2/1") — không cần tra id chương trong DB. */
export function parseChapterRef(ref: string): { chapterId: number } | { seriesId: number; number: number } | null {
  const pair = /^(\d+)\/(\d+)$/.exec(ref.trim());
  if (pair) return { seriesId: Number(pair[1]), number: Number(pair[2]) };
  return /^\d+$/.test(ref.trim()) ? { chapterId: Number(ref) } : null;
}

async function resolveChapterId(ref: string): Promise<number> {
  const parsed = parseChapterRef(ref);
  if (!parsed) throw new Error(`factcheck: không hiểu "${ref}" — dùng id chương hoặc <id bộ>/<số đề tài>`);
  if ("chapterId" in parsed) return parsed.chapterId;
  const [row] = await db().select({ id: chapters.id }).from(chapters).where(and(eq(chapters.seriesId, parsed.seriesId), eq(chapters.number, parsed.number)));
  if (!row) throw new Error(`factcheck: bộ #${parsed.seriesId} không có đề tài số ${parsed.number}`);
  return row.id;
}

/** Soát lại + chốt một kịch bản lịch sử (CLI `factcheck:<id chương | bộ/số>`); đạt → chương `draft` (historyauto xếp hàng dựng), còn lỗi → null (đã báo Telegram). */
export async function recheckHistoryScript(ref: string): Promise<{ chapterId: number; words: number; blocked: boolean } | null> {
  await loadSecrets(true);
  const chapterId = await resolveChapterId(ref);
  const chapter = await getChapter(chapterId);
  const s = await getSeries(chapter.seriesId);
  const skip = recheckSkipReason(isHistoryStory(s), chapter);
  if (skip) {
    console.log(`• Bỏ qua soát lại chương #${chapterId}: ${skip}`);
    return null;
  }
  try {
    const done = await writeChapterStep(chapterId, "finish");
    console.log(done.blocked ? `⚠ Soát lại xong nhưng mở đầu/kịch bản trượt cổng (${done.warning}) — ${done.words} từ` : `✔ Soát lại đạt — ${done.words} từ, đã chốt kịch bản`);
    return { chapterId, words: done.words, blocked: done.blocked };
  } catch (e) {
    if (!(e instanceof FactCheckFailedError)) throw e;
    console.log(`⚠ ${e.message}`);
    return null;
  }
}

/** Viết trọn kịch bản cho đề tài kế tiếp; lỗi sự thật còn sau soát → null (đã báo Telegram, đề tài "chờ sửa").
 * `openingGate` (LIFE-OPENING-GATE AC-1/AC-5, review round 2 #R2-1): KHÁC null (blocked HOẶC pending — "pending"
 * cũng chưa đủ điều kiện, chỉ so `blocked` sẽ lách cổng) — chương vẫn "draft", caller KHÔNG được tự duyệt/xếp
 * hàng dựng (`startNextHistoryVideo`). */
export async function writeHistoryScript(seriesId: number): Promise<{ chapterId: number; words: number; blocked: boolean; openingGate: OpeningGateState | null } | null> {
  await loadSecrets(true);
  const s = await getSeries(seriesId);
  const topics = await db().select().from(chapters).where(eq(chapters.seriesId, seriesId)).orderBy(asc(chapters.number));
  const next = await pickChapterWithinQuota(topics);
  if (!next) {
    console.log(`• ${s.title}: không có đề tài nào để viết lúc này (hết đề tài hoặc hết suất chương hôm nay)`);
    return null;
  }
  console.log(`▶ ${s.title} — đề tài ${next.number}: ${next.title}`);
  const ctx: CrewJobCtx = { seriesId, chapterId: next.id, runUrl: runUrl() };
  // clean-scan-allow: CrewRoleId là union id vai trong sổ nhân sự, chưa có enum; hai dòng gọi giữ nguyên như cũ
  const [writerJob, factCheckerJob] = await withChapterWriteSlot(next.slot, async () => [await recorder.start("writer", ctx), await recorder.start("fact-checker", ctx)] as const);
  try {
    const firstMode = next.content ? "continue" : "start";
    let step = await withChapterWriteSlot(next.slot, () => writeChapterStep(next.id, firstMode));
    console.log(`  lượt đầu: ${step.words} từ`);
    for (let i = 0; i < maxContinues(s.targetWords) && !step.enough; i++) {
      step = await withChapterWriteSlot(next.slot, () => writeChapterStep(next.id, "continue"));
      console.log(`  viết tiếp: ${step.words} từ`);
    }
    const done = await withChapterWriteSlot(next.slot, () => writeChapterStep(next.id, "finish"));
    console.log(`✔ Kịch bản ${done.words} từ — soát sự thật đạt`);
    await writerJob.done({ summary: `Viết ${done.words} từ` });
    if (done.openingGate) await factCheckerJob.returned(done.warning ?? "Mở đầu/kịch bản chưa qua cổng");
    else await factCheckerJob.done({ summary: "Soát sự thật đạt — không có lỗi sự thật" });
    if (done.openingGate) await notify(`⚠️ <b>${escapeHtml(s.title)}</b> — kịch bản "${escapeHtml(next.title)}": ${escapeHtml(done.warning ?? "mở đầu/kịch bản chưa qua cổng (chưa chấm hoặc trượt luật)")} — GIỮ LẠI, chờ đạo hữu duyệt tay 👉 ${WEB_URL}/chapters/${next.id}`);
    return { chapterId: next.id, words: done.words, blocked: done.blocked, openingGate: done.openingGate };
  } catch (e) {
    if (!(e instanceof FactCheckFailedError)) {
      await writerJob.fail(e);
      await factCheckerJob.fail(e);
      throw e;
    }
    console.log(`⚠ ${e.message}:`);
    for (const issue of e.issues) console.log(`  • “${issue.quote}” → ${issue.note}`);
    await writerJob.done({ summary: "Viết xong — chờ sửa sau soát sự thật" });
    await factCheckerJob.returned(e.message.slice(0, 200));
    return null;
  }
}

/** Video lịch sử của bộ xét tới (trường tối thiểu dùng để chọn việc — lấy đủ hơn ở `historyAuto`). */
export type HistoryQueueRow = {
  id: number; status: string; youtubeVideoId: string | null; publishAt: Date | null; meta: VideoMeta | null;
  uploadStatus: "none" | "uploading" | "scheduled" | "failed";
};

/**
 * Video đã dựng xong, QC đạt (status `ready`), chưa có trên YouTube — cũ nhất trước, không có → undefined.
 * Ưu tiên cao nhất: hoàn tất (meta/thumbnail/đăng) một video đã xong trước khi dựng thêm video mới. Bỏ qua
 * video `uploadStatus` `failed` (lượt trước đăng lỗi hoặc thiếu ghi công, đã báo Telegram — chờ chủ kênh xử lý
 * tay) hoặc `scheduled` (đã đăng xong, chỉ chưa kịp đồng bộ `youtubeVideoId`).
 */
type HistoryFinishQueueRow = Pick<HistoryQueueRow, "id" | "status" | "youtubeVideoId" | "uploadStatus" | "meta">;

/** Ưu tiên video đã lưu kết quả QC nhưng thiếu metadata hoặc thumbnail. */
export function pickHistoryVideoToFinish(rows: HistoryFinishQueueRow[]): HistoryQueueRow["id"] | undefined {
  const candidates = rows.filter((video) => !video.youtubeVideoId && video.uploadStatus === "none");
  const pending = candidates.filter((video) => video.status === "rendering" && video.meta?.historyFinishPending);
  const ready = candidates.filter((video) => video.status === "ready");
  return (pending.length ? pending : ready).sort((a, b) => a.id - b.id)[0]?.id;
}

/**
 * Video đang xếp hàng (status `queued`), cũ nhất trước — không có → undefined. CHỈ dựng lại `queued`: `failed` là
 * video đã TRƯỢT QC (keepVideo đặt status này — xem history-render.ts) cần sửa tay rồi "Soát lại"; dựng lại tự
 * động sẽ lặp đúng lỗi QC vô hạn, tốn 1,5–4,5 giờ máy mỗi ngày mà không bao giờ sang đề tài mới. `QuotaExhaustedError`
 * (hết lượt AI giữa chừng, hoặc hết ngân sách dựng cảnh §5 HISTORY-MULTIPASS) trả video về `queued` NGAY —
 * lượt kế tiếp khôi phục `.render` từ cache rồi dựng tiếp từ cảnh còn thiếu. Lỗi hạ tầng khác (mạng, DB…) không
 * được bắt riêng thì kẹt ở `rendering`, chờ `requeueStuck` (daily.ts, 7 giờ) trả về `queued`.
 */
export function pickHistoryVideoToRebuild(rows: Pick<HistoryQueueRow, "id" | "status" | "youtubeVideoId">[]): HistoryQueueRow["id"] | undefined {
  return rows.filter((v) => v.status === "queued" && !v.youtubeVideoId).sort((a, b) => a.id - b.id)[0]?.id;
}

/**
 * Kho video của bộ đang "có trong hệ thống, chưa phát xong" (đếm như `writeSeries` đếm kho chuyện đời/tiên hiệp):
 * mọi trạng thái trừ `failed`/`held`, chưa tới giờ phát (hoặc chưa có lịch), không phải bản gộp. KHÔNG dùng status
 * `ready` đơn thuần — `ready` chỉ tồn tại vài giây tới lúc đăng xong rồi chuyển `published`, đếm theo `ready`
 * luôn ra 0 và daily dispatch dư job lịch sử mỗi ngày. `held` (QC giữ lại, §8.4 Task 12) tính NHƯ `failed`
 * (video chết, chờ chủ kênh xem tay) — không được, để nó chặn job tự động viết/dựng đề tài mới mãi.
 * `awaiting_approval` (chờ chủ kênh duyệt) VẪN tính vào kho — video đó đã dựng xong thật, chỉ chưa đăng.
 */
export function countHistoryBacklog(rows: Pick<HistoryQueueRow, "status" | "publishAt" | "meta">[], now = new Date()): number {
  return rows.filter((v) => v.status !== "failed" && v.status !== "held" && !v.meta?.compilation && (!v.publishAt || v.publishAt > now)).length;
}

/** Kho video lịch sử (mọi trạng thái chưa phát xong) trước khi ngưng viết/dựng thêm — mỗi lượt dựng tới 4,5 giờ, không cần tích nhiều. */
export const HISTORY_BUFFER = 2;

/** Từ ngần này video `awaiting_approval` dồn lại cho MỘT bộ, daily nhắc Telegram chủ kênh thay vì để kho đầy
 * mà job tự động im lặng không dựng/đăng thêm được (§8.4 Task 12 review round 1 #3). */
export const AWAITING_APPROVAL_REMINDER_THRESHOLD = HISTORY_BUFFER;

/** Số video đang `awaiting_approval` của một bộ — dùng để quyết định có cần nhắc Telegram không (`awaitingApprovalReminder`). */
export function countAwaitingApproval(rows: Pick<HistoryQueueRow, "status">[]): number {
  return rows.filter((v) => v.status === "awaiting_approval").length;
}

/** Nhắc Telegram khi một bộ dồn ≥ `AWAITING_APPROVAL_REMINDER_THRESHOLD` video chờ duyệt — `null` nếu chưa tới ngưỡng. */
export function awaitingApprovalReminder(seriesTitle: string, awaitingApprovalCount: number): string | null {
  if (awaitingApprovalCount < AWAITING_APPROVAL_REMINDER_THRESHOLD) return null;
  return `⏳ ${escapeHtml(seriesTitle)}: ${awaitingApprovalCount} video đang chờ duyệt — vào Studio duyệt/trả lại để kho không đầy.`;
}

/** Giữ chỗ nguyên tử cho `historyauto` — hai job cùng gọi lệnh này (vd daily dispatch trễ) không bao giờ dựng trùng một video. */
async function claimHistoryVideo(videoId: number): Promise<boolean> {
  const claimed = await db()
    .update(videos)
    .set({ status: "rendering", error: null, uploadStatus: "none", uploadError: null, updatedAt: new Date() })
    .where(and(eq(videos.id, videoId), inArray(videos.status, ["queued", "failed"]), isNull(videos.youtubeVideoId), withoutRunningLegacyEdit()))
    .returning({ id: videos.id });
  return claimed.length > 0;
}

/**
 * Kịch bản đã soát đạt (status `draft`, không còn lỗi sự thật, có nội dung) mà CHƯA có video — vd sau `factcheck:` soát lại
 * hoặc sửa tay — được xếp hàng dựng trước khi viết đề tài mới (không tốn lượt AI, không bỏ phí kịch bản đã viết).
 * LIFE-OPENING-GATE AC-5 (review round 1 #1): `openingGate` còn "blocked"/"pending" KHÔNG được chọn — trước đây
 * `queueReadyScript` tự duyệt + xếp hàng dựng dù mở đầu/kịch bản chưa qua cổng, lách hoàn toàn cơ chế AC-1.
 */
export function pickReadyScript<T extends { id: number; status: string; content: string; factIssues: unknown; openingGate: OpeningGateState | null }>(list: T[], withVideo: Set<number>): T | undefined {
  return list.find((c) => c.status === "draft" && c.factIssues == null && c.openingGate == null && c.content.trim().length > 0 && !withVideo.has(c.id));
}

/** Duyệt + xếp hàng video cho kịch bản đã sẵn sàng; không có → null. */
async function queueReadyScript(seriesId: number): Promise<number | null> {
  const topics = await db().select().from(chapters).where(eq(chapters.seriesId, seriesId)).orderBy(asc(chapters.number));
  const withVideo = new Set(
    (await db().select({ chapterId: videos.chapterId }).from(videos).innerJoin(chapters, eq(chapters.id, videos.chapterId)).where(eq(chapters.seriesId, seriesId))).map((v) => v.chapterId),
  );
  const ready = pickReadyScript(topics, withVideo);
  if (!ready) return null;
  await db().update(chapters).set({ status: "approved", updatedAt: new Date() }).where(eq(chapters.id, ready.id));
  const [row] = await db().insert(videos).values({ chapterId: ready.id }).returning({ id: videos.id });
  console.log(`✔ Kịch bản đã soát đạt "${ready.title}" → xếp hàng video #${row.id}`);
  return row.id;
}

/**
 * Hết video chờ dựng lại: viết đề tài kế tiếp, duyệt rồi xếp hàng (status `queued` mặc định); không còn đề tài → null.
 * LIFE-OPENING-GATE AC-1/AC-5 (review round 1 #1): mở đầu/kịch bản `blocked` → GIỮ "draft", KHÔNG tự duyệt/xếp
 * hàng dựng (đã báo Telegram trong `writeHistoryScript`) — chờ chủ kênh duyệt tay.
 */
async function startNextHistoryVideo(seriesId: number): Promise<number | null> {
  const written = await writeHistoryScript(seriesId);
  if (!written) return null;
  // Review round 2 #R2-1: chặn ở `openingGate != null` (blocked HOẶC pending), không chỉ `blocked` — "pending"
  // (Critic hết quota giữa lượt KẾT, review round 1 #4) cũng chưa qua cổng, chỉ so `blocked` sẽ lách cổng.
  if (hasUnresolvedOpeningGate([written])) {
    console.log(`• lịch sử #${written.chapterId}: mở đầu/kịch bản chưa qua cổng (chưa chấm hoặc trượt luật) — giữ "draft", chờ chủ kênh duyệt tay (không tự xếp hàng dựng).`);
    return null;
  }
  await db().update(chapters).set({ status: "approved", updatedAt: new Date() }).where(eq(chapters.id, written.chapterId));
  const [row] = await db().insert(videos).values({ chapterId: written.chapterId }).returning({ id: videos.id });
  return row.id;
}

/** Đưa metadata ảnh đã lưu (không có file — xem `persistHistoryCredits`) về `ArtImage[]` cho `historyVideoMeta`/`pickThumbnailImage` dùng chung. */
function creditsFromStoredMeta(stored: NonNullable<VideoMeta["historyCredits"]>): HistoryCredits {
  return { images: stored.images.map((image) => ({ ...image, file: "" })), musicFiles: stored.musicFiles };
}

/**
 * Có historyCredits thật (không phải mặc định rỗng vì resume thiếu dữ liệu) không — kiểm thẳng bản ghi
 * `images`/`musicFiles`, không suy qua một trường proxy (vd chỉ nhạc). `null` = không tìm được bản ghi
 * `videos.meta.historyCredits` nào (resume job khác chưa lưu, hoặc video dựng tay bằng `historyvideo:` từ
 * trước khi có trường này) — KHÔNG được đăng vì sẽ thiếu ghi công bắt buộc của giấy phép CC BY (nhạc) / CC
 * BY-SA (ảnh).
 */
export function hasRequiredCredits(credits: HistoryCredits | null): credits is HistoryCredits {
  return credits !== null && (credits.images.length > 0 || credits.musicFiles.length > 0);
}

/** Meta để đăng + dòng ghi công ảnh không vừa mô tả (lưu vào `meta.overflowCredits`, đăng bình luận SAU khi video công khai — xem `postPendingCreditComments` ở comment.ts). */
type HistoryFinishMeta = { meta: VideoMeta; overflowCredits: string[] };

/** Đầu vào của `resolveHistoryMeta`: video + bộ truyện + ghi công đã dựng + meta hiện có (null = chưa có). */
type ResolveHistoryMetaInput = { series: Series; chapter: Chapter; credits: HistoryCredits; existing: VideoMeta | null };

/**
 * Ảnh ghi công chưa nằm trong mô tả hiện có — dùng khi meta cũ (sinh trước khi có trường `overflowCredits`,
 * hoặc job chết giữa lúc lưu) không có sẵn danh sách này. So bằng tên file ("File:Xxx.jpg" là định danh duy
 * nhất trên Commons) có xuất hiện nguyên văn trong mô tả hay không — mô tả luôn in tên file ở dòng ghi công.
 */
export function recoverOverflowCredits(existingDescription: string, images: ArtImage[]): string[] {
  return dedupeArtImages(images)
    .filter((image) => !image.synthetic && !existingDescription.includes(image.title))
    .map(artCreditLine);
}

/**
 * Tiêu đề/mô tả/thumbnail: chủ kênh đã có (sửa tay hoặc lượt trước đã sinh) thì GIỮ NGUYÊN, không gọi AI viết
 * lại tốn quota lẫn mất bản chủ kênh sửa; chưa có thì sinh mới. `overflowCredits` đọc lại từ meta đã lưu —
 * KHÔNG trả rỗng khi chủ kênh đã có meta, nếu không lượt hoàn tất sau sẽ làm mất ghi công ảnh còn dư.
 */
async function resolveHistoryMeta(video: ResolveHistoryMetaInput, ctx: CrewJobCtx): Promise<HistoryFinishMeta> {
  if (video.existing?.title) {
    if (video.existing.historyFinishPending) {
      const body = video.existing.description.split(/\n\n(?=Nguồn tư liệu: Wikipedia|Nhạc nền:|Tranh\/ảnh tư liệu|Các khung có chữ “Minh họa”)/u, 1)[0];
      const { description, overflowCredits } = buildHistoryDescription(body, { chapter: video.chapter, ...video.credits });
      return { meta: { ...video.existing, description }, overflowCredits };
    }
    const overflowCredits = video.existing.overflowCredits ?? recoverOverflowCredits(video.existing.description, video.credits.images);
    return { meta: video.existing, overflowCredits };
  }
  const job = await recorder.start("seo", ctx);
  try {
    const result = await historyVideoMeta({ series: video.series, chapter: video.chapter, images: video.credits.images, musicFiles: video.credits.musicFiles });
    await job.done({ summary: `Tiêu đề: ${result.meta.title}` });
    return result;
  } catch (e) {
    await job.fail(e);
    throw e;
  }
}

type FinishHistoryVideoInput = { videoId: number; series: Series; allowAutoPublish: boolean };
const HISTORY_FINISH_LEASE_MS = 1_800_000;

/** Giữ chỗ hoàn tất metadata. Sau crash, lịch chạy sau lấy lại lease mà không dựng lại video. */
async function claimHistoryFinish(videoId: number, claim: string) {
  return db().update(videos)
    .set({
      status: "rendering",
      meta: sql`coalesce(${videos.meta}, '{}'::jsonb) || jsonb_build_object('historyFinishClaimedAt', ${claim}::text, 'historyFinishPending', true)`,
      updatedAt: new Date(),
    })
    .where(and(
      eq(videos.id, videoId), withoutRunningLegacyEdit(), isNull(videos.youtubeVideoId), eq(videos.uploadStatus, "none"),
      sql`${videos.assets}->>'long.mp4' is not null`,
      or(eq(videos.status, "ready"), and(eq(videos.status, "rendering"), sql`${videos.meta}->>'historyFinishPending' = 'true'`)),
      sql`coalesce(${videos.meta}->>'historyFinishClaimedAt', '') < ${new Date(Date.now() - HISTORY_FINISH_LEASE_MS).toISOString()}`,
    ))
    .returning();
}

async function finishHistoryVideo(o: FinishHistoryVideoInput) {
  const { videoId, series: s } = o;
  const claim = new Date().toISOString();
  const [video] = await claimHistoryFinish(videoId, claim);
  if (!video) return;
  const owned = and(
    eq(videos.id, videoId), isNull(videos.youtubeVideoId), eq(videos.uploadStatus, "none"),
    eq(videos.status, "rendering"),
    sql`${videos.assets}->>'long.mp4' = ${String(video.assets["long.mp4"])}`,
    sql`${videos.runUrl} is not distinct from ${video.runUrl}::text`,
    sql`${videos.meta}->>'historyFinishPending' = 'true'`,
    sql`${videos.meta}->>'historyFinishClaimedAt' = ${claim}`,
  );
  let stage: string | undefined;
  try {
    const stored = video.meta?.historyCredits;
    const credits = stored ? creditsFromStoredMeta(stored) : null;
    if (!hasRequiredCredits(credits)) {
      const reason = "Thiếu dữ liệu ghi công nhạc/ảnh (historyCredits).";
      await db().update(videos)
        .set({ status: "held", uploadStatus: "failed", uploadError: reason, updatedAt: new Date(),
          meta: sql`${videos.meta} - 'historyFinishClaimedAt' - 'historyFinishPending'` })
        .where(owned);
      await notify(`⚠️ Video lịch sử #${videoId}: ${reason} 👉 ${WEB_URL}/videos/${videoId}`);
      return;
    }

    const chapter = await getChapter(video.chapterId);
    const dir = path.resolve(".render", `history-${videoId}`);
    await mkdir(dir, { recursive: true });
    stage = await mkdtemp(path.join(dir, "finish-"));
    const ctx: CrewJobCtx = { videoId, chapterId: video.chapterId, seriesId: s.id, runUrl: runUrl() };
    const { meta, overflowCredits } = await resolveHistoryMeta({ series: s, chapter, credits, existing: video.meta }, ctx);
    const src = await resolveThumbnailSource(credits.images, stage);
    const graphicJob = await recorder.start("graphic", ctx);
    let thumb: string;
    let thumbnailAssetId: number | undefined;
    try {
      thumb = await thumbnail(stage, thumbnailFallbackPrompt(chapter.title), meta.thumbnailText ?? "", src ? { src } : {});
      // Each lease uploads under a unique name. Only the lease holder can set the canonical alias.
      const thumbnailAssetName = `history-thumbnail-${randomUUID()}.jpg`;
      thumbnailAssetId = await uploadAsset(videoId, await ensureRelease(videoId, false), thumb, thumbnailAssetName);
      if (!thumbnailAssetId) throw new Error("Chưa lưu được thumbnail lên release.");
    } catch (error) {
      await graphicJob.fail(error);
      throw error;
    }
    await graphicJob.done({ summary: src ? "Thumbnail từ ảnh tư liệu" : "Thumbnail AI vẽ" });

    const publishAt = await keepOrNextSlot(video.publishAt, s.channel);
    const publish = o.allowAutoPublish && await autoPublishEligible(videoId);
    const file = publish ? path.join(stage, "long.mp4") : null;
    if (file) await downloadReleaseAsset(video.assets["long.mp4"], file);
    const approvalStatus = video.qc?.decision === "approval" ? "awaiting_approval" : "ready";
    const finalMeta = { ...video.meta, ...meta, overflowCredits };
    delete finalMeta.historyFinishClaimedAt;
    delete finalMeta.historyFinishPending;
    const [finished] = await db().update(videos)
      .set({ status: approvalStatus, meta: finalMeta, publishAt, updatedAt: new Date(),
        assets: sql`${videos.assets} || jsonb_build_object('thumbnail.jpg', ${thumbnailAssetId}::bigint)`,
        ...(publish ? { uploadStatus: "uploading" as const, uploadError: null } : {}) })
      .where(owned).returning({ id: videos.id });
    if (finished && file) await publishToYoutube(videoId, { long: file, longAssetId: video.assets["long.mp4"], thumb });
  } catch (error) {
    await db().update(videos).set({ meta: sql`${videos.meta} - 'historyFinishClaimedAt'` }).where(owned);
    throw error;
  } finally {
    if (stage) await rm(stage, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Một lượt `historyAuto`: đúng MỘT nhánh ưu tiên (a/b/c/d) rồi thoát — không gộp nhiều việc nặng vào một job. */
async function historyAutoStep(seriesId: number, s: Series): Promise<void> {
  const rows = await db()
    .select({
      id: videos.id, status: videos.status, youtubeVideoId: videos.youtubeVideoId, publishAt: videos.publishAt, meta: videos.meta,
      uploadStatus: videos.uploadStatus,
      withoutLegacyEdit: sql<boolean>`${withoutRunningLegacyEdit()}`,
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(eq(chapters.seriesId, seriesId))
    .orderBy(asc(videos.id));

  const eligibleRows = rows.filter((video) => video.withoutLegacyEdit);
  const toFinish = pickHistoryVideoToFinish(eligibleRows);
  const pending = rows.find((video) => video.id === toFinish && video.meta?.historyFinishPending);
  if (toFinish && (pending || await autoPublishEligible(toFinish))) {
    await finishHistoryVideo({ videoId: toFinish, series: s, allowAutoPublish: true });
    return;
  }

  const toRebuild = pickHistoryVideoToRebuild(eligibleRows);
  if (toRebuild) {
    await buildHistoryVideo(toRebuild, true);
    return;
  }

  const backlog = countHistoryBacklog(rows);
  if (backlog >= HISTORY_BUFFER) {
    console.log(`• ${s.title}: kho đủ ${backlog}/${HISTORY_BUFFER} — chưa cần viết/dựng thêm`);
    return;
  }

  const queued = await queueReadyScript(seriesId);
  if (queued) {
    console.log(`✔ ${s.title}: video #${queued} xếp hàng từ kịch bản có sẵn — để lượt daily kế tiếp dựng`);
    return;
  }

  // LIFE-OPENING-GATE review round 1 (blocker, áp cho cả lịch sử): còn kịch bản "draft" blocked/pending (chưa
  // qua cổng mở đầu/kịch bản) thì KHÔNG viết đề tài MỚI — trước đây `startNextHistoryVideo` cứ viết tiếp mỗi
  // lượt (mỗi topic mới, không lặp đúng chương cũ) dù chương trước vẫn bị chặn, đốt quota vô hạn.
  const draftTopics = await db().select({ id: chapters.id, openingGate: chapters.openingGate }).from(chapters).where(and(eq(chapters.seriesId, seriesId), eq(chapters.status, "draft")));
  if (hasUnresolvedOpeningGate(draftTopics)) {
    console.log(`• ${s.title}: còn kịch bản "draft" chờ xử lý cổng mở đầu/kịch bản (blocked/pending) — không viết đề tài mới tới khi chủ kênh duyệt tay/sửa`);
    // Review round 2 (minor): báo Telegram ĐÚNG MỘT LẦN khi bộ TẠM DỪNG vì cổng, không lặp mỗi lượt historyauto sau.
    await notifyUnresolvedOpeningGateOnce({ seriesTitle: s.title, noun: "kịch bản", draftChapters: draftTopics });
    return;
  }

  const videoId = await startNextHistoryVideo(seriesId);
  if (!videoId) {
    // writeHistoryScript trả null cả khi hết đề tài lẫn khi kịch bản còn lỗi sự thật (đã in chi tiết + báo Telegram ở trên).
    console.log(`• ${s.title}: lượt này chưa có video mới (hết đề tài hoặc kịch bản còn lỗi sự thật — xem dòng trên); lượt sau viết đề tài kế`);
    return;
  }
  console.log(`✔ ${s.title}: đã viết + duyệt video #${videoId} — để lượt daily kế tiếp dựng`);
}

/**
 * Hết ngân sách dựng cảnh giữa lượt (`HistoryScenesPendingError`): KHÔNG tự đẩy lượt kế nếu lượt này chưa dựng
 * thêm được cảnh nào (`builtThisPass < 1`, I1 review round 2) — đẩy vô điều kiện sẽ lặp job 4,5 giờ vô hạn mà
 * không bao giờ tiến (vd mọi cảnh còn lại cùng hỏng một lý do). Notify đúng VIỆC THẬT ĐÃ LÀM (I1-log): chỉ báo
 * "đã đẩy lượt kế" sau khi `dispatchHistoryAuto` xác nhận dispatch thành công, không báo trước khi biết kết quả.
 */
export async function resumeOrStopAfterBudget(seriesId: number, title: string, e: HistoryScenesPendingError): Promise<void> {
  console.log(`⏱ ${title}: ${e.message}`);
  if (e.builtThisPass < 1) {
    await notify(`⏸ Kênh lịch sử <b>${escapeHtml(title)}</b>: lượt này không dựng thêm được cảnh nào, tạm ngưng tự đẩy lượt kế — video vẫn \`queued\`, daily sẽ tự dựng lại.\n${escapeHtml(e.message.slice(0, 200))}`);
    return;
  }
  const dispatched = await dispatchHistoryAuto(seriesId).catch((error) => {
    console.warn(`⚠ Không đẩy được lượt kế tiếp cho ${title}:`, error instanceof Error ? error.message : error);
    return false;
  });
  await notify(dispatched
    ? `⏱ Kênh lịch sử <b>${escapeHtml(title)}</b> hết ngân sách dựng cảnh lượt này — đã đẩy lượt kế tiếp ngay.\n${escapeHtml(e.message.slice(0, 200))}`
    : `⏱ Kênh lịch sử <b>${escapeHtml(title)}</b> hết ngân sách dựng cảnh lượt này — chưa đẩy được lượt kế, chờ daily dispatch.\n${escapeHtml(e.message.slice(0, 200))}`);
}

/**
 * Trọn vòng tự chạy một bộ lịch sử (CLI: render.ts "historyauto:<seriesId>"). Mọi lỗi ở bước hoàn tất (meta/
 * thumbnail/release/đăng) đều báo Telegram, không nuốt im. Hết ngân sách dựng cảnh (`HistoryScenesPendingError`)
 * → `resumeOrStopAfterBudget` (đẩy lượt kế NGAY nếu đã tiến) rồi thoát mã 0; hết quota AI free thật
 * (`QuotaExhaustedError` khác) → chỉ báo rồi thoát mã 0, chờ daily dispatch (reset quota theo ngày, đẩy sớm vô
 * nghĩa); lỗi khác báo rồi ném lại để job Actions hiện đỏ.
 */
export async function historyAuto(seriesId: number): Promise<void> {
  await loadSecrets(true);
  if (await studioAiPaused()) return;
  const s = await getSeries(seriesId);
  try {
    await historyAutoStep(seriesId, s);
  } catch (e) {
    if (e instanceof HistoryScenesPendingError) return resumeOrStopAfterBudget(seriesId, s.title, e);
    if (e instanceof VoiceUnavailableError) return console.log(`⏸ ${s.title}: giọng đọc chưa dùng được, video chờ lượt sau — ${e.message}`);
    if (e instanceof QuotaExhaustedError) {
      console.log(`⏸ ${s.title}: ${e.message}`);
      await notify(`⏸ Kênh lịch sử <b>${escapeHtml(s.title)}</b> hết lượt AI free hôm nay — tự chạy tiếp lượt sau.\n${escapeHtml(e.message.slice(0, 200))}`);
      return;
    }
    const msg = e instanceof Error ? e.message : String(e);
    console.error(e);
    if (e instanceof VoiceGiveUpError) throw e; // renderHistoryVideo đã báo Telegram về giọng đọc
    await notify(`❌ <b>Kênh lịch sử ${escapeHtml(s.title)} lỗi</b> (historyauto:${seriesId}):\n${escapeHtml(msg.slice(0, 500))}`);
    throw e;
  }
}
