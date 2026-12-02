// Viết một kịch bản lịch sử (CLI: render.ts "historyscript:<seriesId>"): đề tài kế tiếp → gom hồ sơ → viết nhiều lượt → soát sự thật.
// historyAuto (CLI: "historyauto:<seriesId>") là trọn vòng tự chạy, MỖI LƯỢT CHỈ LÀM MỘT VIỆC NẶNG theo thứ tự ưu
// tiên (daily.ts dispatch job riêng ~3 giờ/lần vì dựng tới 4,5 giờ): (a) có video đã dựng xong (ready), chưa đăng,
// VÀ đăng được ngay → chỉ hoàn tất (meta/thumbnail/đăng); (b) có video đang xếp hàng (queued) → claim + dựng (+
// hoàn tất nếu đạt); (c) kho chờ đăng đã đủ → thôi; (d) hết thì viết đề tài mới rồi xếp hàng, để lượt daily kế tiếp dựng.
import path from "node:path";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, videos, type Chapter, type Series, type VideoMeta } from "@/db/schema";
import { QuotaExhaustedError } from "@/lib/ai";
import { loadSecrets } from "@/lib/secrets";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import { FactCheckFailedError } from "@/lib/story/fact-check";
import { isHistoryStory, pickChapterToWrite } from "@/lib/story/history";
import { maxContinues } from "@/lib/story/prompts";
import { getChapter, getSeries, writeChapterStep } from "@/lib/story/service";
import { WIKI_USER_AGENT } from "@/lib/story/wiki-api";
import { CrewRecorder, runUrl, type CrewJobCtx } from "./crew";
import { artCreditLine, buildHistoryDescription, dedupeArtImages, historyVideoMeta, pickThumbnailImage } from "./history-meta";
import { canonicalLongAssetName, ensureRelease, uploadAsset } from "./release";
import { thumbnail } from "./render";
import { keepOrNextSlot } from "./schedule";
import type { ArtImage } from "./scene-art";
import { autoPublishEligible, publishToYoutube } from "./youtube";

const run = promisify(execFile);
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
export async function buildHistoryVideo(videoId: number, allowAutoPublish = false) {
  await loadSecrets(true);
  const { renderHistoryVideo, HistoryQcError } = await import("./history-render");
  const [current] = await db().select({ meta: videos.meta, chapterId: videos.chapterId }).from(videos).where(eq(videos.id, videoId));
  if (!current) throw new Error(`Không có video #${videoId}`);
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
    await finishHistoryVideo({ videoId, series: await getVideoSeries(), finishedFile: made.file, allowAutoPublish });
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
export async function recheckHistoryScript(ref: string): Promise<{ chapterId: number; words: number } | null> {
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
    console.log(`✔ Soát lại đạt — ${done.words} từ, đã chốt kịch bản`);
    return { chapterId, words: done.words };
  } catch (e) {
    if (!(e instanceof FactCheckFailedError)) throw e;
    console.log(`⚠ ${e.message}`);
    return null;
  }
}

/** Viết trọn kịch bản cho đề tài kế tiếp; lỗi sự thật còn sau soát → null (đã báo Telegram, đề tài "chờ sửa"). */
export async function writeHistoryScript(seriesId: number): Promise<{ chapterId: number; words: number } | null> {
  await loadSecrets(true);
  const s = await getSeries(seriesId);
  const topics = await db().select().from(chapters).where(eq(chapters.seriesId, seriesId)).orderBy(asc(chapters.number));
  const next = pickChapterToWrite(topics);
  if (!next) {
    console.log(`• ${s.title}: không còn đề tài nào để viết`);
    return null;
  }
  console.log(`▶ ${s.title} — đề tài ${next.number}: ${next.title}`);
  const ctx: CrewJobCtx = { seriesId, chapterId: next.id, runUrl: runUrl() };
  const writerJob = await recorder.start("writer", ctx);
  const factCheckerJob = await recorder.start("fact-checker", ctx);
  try {
    let step = await writeChapterStep(next.id, next.content ? "continue" : "start");
    console.log(`  lượt đầu: ${step.words} từ`);
    for (let i = 0; i < maxContinues(s.targetWords) && !step.enough; i++) {
      step = await writeChapterStep(next.id, "continue");
      console.log(`  viết tiếp: ${step.words} từ`);
    }
    const done = await writeChapterStep(next.id, "finish");
    console.log(`✔ Kịch bản ${done.words} từ — soát sự thật đạt`);
    await writerJob.done({ summary: `Viết ${done.words} từ` });
    await factCheckerJob.done({ summary: "Soát sự thật đạt — không có lỗi sự thật" });
    return { chapterId: next.id, words: done.words };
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
 * động sẽ lặp đúng lỗi QC vô hạn, tốn 1,5–4,5 giờ máy mỗi ngày mà không bao giờ sang đề tài mới. Lỗi hạ tầng thật
 * (mạng, hết quota giữa chừng) không làm video rơi về `failed` — nó kẹt ở `rendering`, và `requeueStuck`
 * (daily.ts, chờ 7 giờ cho video lịch sử) mới trả nó về `queued`.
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
    .where(and(eq(videos.id, videoId), inArray(videos.status, ["queued", "failed"]), isNull(videos.youtubeVideoId)))
    .returning({ id: videos.id });
  return claimed.length > 0;
}

/**
 * Kịch bản đã soát đạt (status `draft`, không còn lỗi sự thật, có nội dung) mà CHƯA có video — vd sau `factcheck:` soát lại
 * hoặc sửa tay — được xếp hàng dựng trước khi viết đề tài mới (không tốn lượt AI, không bỏ phí kịch bản đã viết).
 */
export function pickReadyScript<T extends { id: number; status: string; content: string; factIssues: unknown }>(list: T[], withVideo: Set<number>): T | undefined {
  return list.find((c) => c.status === "draft" && c.factIssues == null && c.content.trim().length > 0 && !withVideo.has(c.id));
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

/** Hết video chờ dựng lại: viết đề tài kế tiếp, duyệt rồi xếp hàng (status `queued` mặc định); không còn đề tài → null. */
async function startNextHistoryVideo(seriesId: number): Promise<number | null> {
  const written = await writeHistoryScript(seriesId);
  if (!written) return null;
  await db().update(chapters).set({ status: "approved", updatedAt: new Date() }).where(eq(chapters.id, written.chapterId));
  const [row] = await db().insert(videos).values({ chapterId: written.chapterId }).returning({ id: videos.id });
  return row.id;
}

/** Ảnh tư liệu không có sẵn (và không tải lại được từ Commons) thì AI vẽ tạm cho thumbnail. */
const thumbnailFallbackPrompt = (chapterTitle: string) =>
  `Historical documentary illustration, ${chapterTitle}, old woodblock print / engraving style, aged paper, muted sepia, period-correct, no text`;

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

const COMMONS_THUMB_WIDTH = 1920;

type CommonsImageInfoResponse = { query?: { pages?: Record<string, { imageinfo?: { thumburl?: string }[] }> } };

/** Đường dẫn ảnh gốc trên Commons theo đúng tên file đã ghi công — không có → null (API lỗi, ảnh bị xoá…). */
async function resolveCommonsImageUrl(title: string): Promise<string | null> {
  const params = new URLSearchParams({ action: "query", format: "json", titles: title, prop: "imageinfo", iiprop: "url", iiurlwidth: String(COMMONS_THUMB_WIDTH) });
  const data = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { "User-Agent": WIKI_USER_AGENT } })
    .then((res) => (res.ok ? (res.json() as Promise<CommonsImageInfoResponse>) : null))
    .catch(() => null);
  const page = Object.values(data?.query?.pages ?? {})[0];
  return page?.imageinfo?.[0]?.thumburl ?? null;
}

/** Tải lại ảnh tư liệu Commons về `dir` theo tên file đã ghi công (job hoàn tất không phải job đã dựng, không còn file cục bộ); lỗi → null (lùi về AI vẽ). */
async function downloadCommonsThumbnailSource(image: ArtImage, dir: string): Promise<string | null> {
  const direct = await resolveCommonsImageUrl(image.title);
  if (!direct) return null;
  const imageBytes = await fetch(direct, { headers: { "User-Agent": WIKI_USER_AGENT } })
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .catch(() => null);
  if (!imageBytes) return null;
  const file = path.join(dir, "thumb-src.jpg");
  await writeFile(file, Buffer.from(imageBytes));
  return file;
}

/**
 * Ảnh dùng cho thumbnail: file cục bộ có sẵn (vừa dựng trong lượt này) thì dùng ngay; đã resume từ DB (không
 * còn file) thì tải lại từ Commons theo tên file đã ghi công — chủ kênh ghét ảnh AI (FLUX), chỉ lùi về AI vẽ khi
 * không còn ảnh tư liệu thật nào dùng được.
 */
async function resolveThumbnailSource(images: ArtImage[], dir: string): Promise<string | null> {
  const picked = pickThumbnailImage(images);
  if (!picked || picked.synthetic) return null;
  if (picked.file && (await stat(picked.file).then(() => true, () => false))) return picked.file;
  return downloadCommonsThumbnailSource(picked, dir);
}

/**
 * File `long.mp4` của video đã dựng — có sẵn cục bộ (vừa dựng trong lượt này) thì dùng luôn; không thì tải lại từ
 * release (job hoàn tất chạy trên runner khác runner đã dựng — đĩa không giữ qua lượt dispatch).
 */
async function downloadKeptHistoryVideo(videoId: number, dir: string): Promise<string> {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error(`Video #${videoId}: không còn file dựng cục bộ và thiếu GITHUB_REPOSITORY để tải lại từ release.`);
  await mkdir(dir, { recursive: true });
  const [row] = await db().select({ assets: videos.assets }).from(videos).where(eq(videos.id, videoId));
  const name = canonicalLongAssetName(row?.assets ?? {});
  await run("gh", ["release", "download", `video-${videoId}`, "--repo", repo, "-p", name, "-D", dir, "--clobber"]);
  return path.join(dir, name);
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

type FinishHistoryVideoInput = { videoId: number; series: Series; allowAutoPublish: boolean; finishedFile?: string };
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
      eq(videos.id, videoId), isNull(videos.youtubeVideoId), eq(videos.uploadStatus, "none"),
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
    const file = publish ? o.finishedFile ?? await downloadKeptHistoryVideo(videoId, stage) : null;
    const approvalStatus = video.qc?.decision === "approval" ? "awaiting_approval" : "ready";
    const finalMeta = { ...video.meta, ...meta, overflowCredits };
    delete finalMeta.historyFinishClaimedAt;
    delete finalMeta.historyFinishPending;
    const [finished] = await db().update(videos)
      .set({ status: approvalStatus, meta: finalMeta, publishAt, updatedAt: new Date(),
        assets: sql`${videos.assets} || jsonb_build_object('thumbnail.jpg', ${thumbnailAssetId}::bigint)`,
        ...(publish ? { uploadStatus: "uploading" as const, uploadError: null } : {}) })
      .where(owned).returning({ id: videos.id });
    if (finished && file) await publishToYoutube(videoId, { long: file, thumb });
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
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .where(eq(chapters.seriesId, seriesId))
    .orderBy(asc(videos.id));

  const toFinish = pickHistoryVideoToFinish(rows);
  const pending = rows.find((video) => video.id === toFinish && video.meta?.historyFinishPending);
  if (toFinish && (pending || await autoPublishEligible(toFinish))) {
    await finishHistoryVideo({ videoId: toFinish, series: s, allowAutoPublish: true });
    return;
  }

  const toRebuild = pickHistoryVideoToRebuild(rows);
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

  const videoId = await startNextHistoryVideo(seriesId);
  if (!videoId) {
    // writeHistoryScript trả null cả khi hết đề tài lẫn khi kịch bản còn lỗi sự thật (đã in chi tiết + báo Telegram ở trên).
    console.log(`• ${s.title}: lượt này chưa có video mới (hết đề tài hoặc kịch bản còn lỗi sự thật — xem dòng trên); lượt sau viết đề tài kế`);
    return;
  }
  console.log(`✔ ${s.title}: đã viết + duyệt video #${videoId} — để lượt daily kế tiếp dựng`);
}

/**
 * Trọn vòng tự chạy một bộ lịch sử (CLI: render.ts "historyauto:<seriesId>"). Mọi lỗi ở bước hoàn tất (meta/
 * thumbnail/release/đăng) đều báo Telegram, không nuốt im — hết quota AI free thì chỉ báo rồi thoát mã 0 (lượt
 * daily kế tiếp làm tiếp), lỗi khác báo rồi ném lại để job Actions hiện đỏ.
 */
export async function historyAuto(seriesId: number): Promise<void> {
  await loadSecrets(true);
  const s = await getSeries(seriesId);
  try {
    await historyAutoStep(seriesId, s);
  } catch (e) {
    if (e instanceof QuotaExhaustedError) {
      console.log(`⏸ ${s.title}: ${e.message}`);
      await notify(`⏸ Kênh lịch sử <b>${escapeHtml(s.title)}</b> hết lượt AI free hôm nay — tự chạy tiếp lượt sau.\n${escapeHtml(e.message.slice(0, 200))}`);
      return;
    }
    const msg = e instanceof Error ? e.message : String(e);
    console.error(e);
    await notify(`❌ <b>Kênh lịch sử ${escapeHtml(s.title)} lỗi</b> (historyauto:${seriesId}):\n${escapeHtml(msg.slice(0, 500))}`);
    throw e;
  }
}
