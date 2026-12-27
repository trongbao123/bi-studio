import { once } from "node:events";
import { rm } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";
import { SectionState } from "@/lib/flow/enums/SectionState.enum";
import type { RenderSection } from "@/lib/flow/progress";
import {
  SECTION_PREVIEW_DECODER, SECTION_PREVIEW_DIGITS, SECTION_PREVIEW_DROP_TIMEOUT_MS, SECTION_PREVIEW_ENCODER, SECTION_PREVIEW_LIMITS, SECTION_PREVIEW_NAME,
  SECTION_PREVIEW_PICTURE,
} from "./constants/section-preview.constant";
import { ffmpegAbortable } from "./ffmpeg";
import type { RadioSection, RadioSectionHooks } from "./radio-compositor";
import type { PreviewJob, PreviewLimits, SectionPreviewsSource } from "./section-preview.types";
import { listReleaseAssets, removeReleaseAssets, uploadAssetWithSignal } from "./release";

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;

function durationText(milliseconds: number): string {
  const seconds = Math.round(milliseconds / MS_PER_SECOND);
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const rest = seconds % SECONDS_PER_MINUTE;

  return minutes > 0 ? `${minutes} phút ${rest} giây` : `${rest} giây`;
}

async function outlives({ work, limitMs }: { work: Promise<void>; limitMs: number }): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(true), limitMs); });
  try {
    const finished = work.then(() => false);

    return await Promise.race([finished, expired]);
  } finally {
    clearTimeout(timer);
  }
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Trần thời gian của một clip: bằng thời lượng đoạn, kẹp trong khoảng cho phép.
 *
 * @param clip - Số giây của đoạn và ngưỡng.
 * @returns Mili giây.
 */
export function clipLimitMs({ seconds, limits }: { seconds: number; limits: PreviewLimits }): number {
  const sectionMs = seconds * MS_PER_SECOND;
  const floored = Math.max(limits.minClipMs, sectionMs);

  return Math.min(limits.maxClipMs, floored);
}

/**
 * Ghi từng đoạn radio vào tiến độ và tạo clip xem trước nối đuôi, mỗi lúc một clip.
 *
 * @remarks
 * Clip hỏng hoặc treo chỉ cảnh báo; không hàm nào ở đây làm hỏng lượt dựng.
 */
export class SectionPreviews implements RadioSectionHooks {
  private readonly items = new Map<number, RenderSection>();
  private readonly limits: PreviewLimits;
  private total = 0;
  private queue: Promise<void> = Promise.resolve();
  private failures = 0;
  private isOff: boolean;
  private current: AbortController | null = null;

  /**
   * @param source - Video, release, tiếng đã trộn, thư mục và nơi ghi tiến độ.
   */
  constructor(private readonly source: SectionPreviewsSource) {
    this.limits = source.limits ?? SECTION_PREVIEW_LIMITS;
    this.isOff = !source.releaseId;
  }

  /**
   * Ghi đoạn đang ghép.
   *
   * @param section - Vị trí đoạn.
   */
  onStart({ index, total, start, seconds }: RadioSection): void {
    this.total = total;
    this.items.set(index, { i: index, start, end: start + seconds, state: SectionState.Run, startedAt: new Date().toISOString() });
    this.publish();
  }

  /**
   * Đánh dấu đoạn xong rồi xếp clip vào hàng đợi.
   *
   * @param section - Vị trí và file hình của đoạn.
   */
  onDone(section: RadioSection & { file: string }): void {
    const record = this.finish({ index: section.index, state: SectionState.Done });
    if (!record) {
      return;
    }

    const spent = Date.now() - Date.parse(record.startedAt);
    this.source.track.log("video", `Xong đoạn ${section.index + 1} (${durationText(spent)})`);
    this.queue = this.queue.then(() => this.preview({ section, record }));
  }

  /**
   * Đánh dấu đoạn lỗi.
   *
   * @param section - Vị trí đoạn.
   */
  onError({ index }: RadioSection): void {
    this.finish({ index, state: SectionState.Error });
    this.source.track.log("video", `Đoạn ${index + 1} lỗi`);
  }

  /** Đợi hàng đợi clip, quá trần thì huỷ phần còn lại. */
  async settle(): Promise<void> {
    const isExpired = await outlives({ work: this.queue, limitMs: this.limits.settleMs });
    if (isExpired) {
      this.isOff = true;
      this.current?.abort();
      console.warn("⚠ Clip xem trước quá trần đợi — bỏ phần còn lại.");
    }
  }

  private finish({ index, state }: { index: number; state: SectionState }): RenderSection | undefined {
    const record = this.items.get(index);
    if (record) {
      record.state = state;
      record.finishedAt = new Date().toISOString();
      this.publish();
    }

    return record;
  }

  private publish(): void {
    const items = [...this.items.values()].map((item) => ({ ...item }));
    this.source.track.set({ sections: { total: this.total, items } });
  }

  private async preview(job: PreviewJob): Promise<void> {
    if (this.isOff) {
      return;
    }

    const controller = new AbortController();
    this.current = controller;
    const number = String(job.section.index + 1).padStart(SECTION_PREVIEW_DIGITS, "0");
    const name = `preview-${number}.mp4`;
    const out = path.join(this.source.dir, name);
    const aborted = once(controller.signal, "abort").then(() => { throw new Error("quá giờ"); });
    const limitMs = clipLimitMs({ seconds: job.section.seconds, limits: this.limits });
    const timer = setTimeout(() => controller.abort(), limitMs);
    try {
      const assetId = await Promise.race([this.makeClip({ job, out, signal: controller.signal }), aborted]);
      if (assetId) {
        Object.assign(job.record, { file: name, assetId });
        this.publish();
      }
      this.failures = 0;
    } catch (error) {
      console.warn(`⚠ Clip xem trước ${name} lỗi: ${reasonOf(error)}`);
      this.failures += 1;
      this.isOff ||= this.failures >= this.limits.maxConsecutiveFailures;
    } finally {
      clearTimeout(timer);
      await rm(out, { force: true }).catch((error: unknown) => console.warn(`⚠ Không xoá được ${name}: ${reasonOf(error)}`));
    }
  }

  private async makeClip({ job, out, signal }: { job: PreviewJob; out: string; signal: AbortSignal }) {
    const { videoId, releaseId, soundtrack } = this.source;
    const { file, start, seconds } = job.section;
    const args = [
      ...SECTION_PREVIEW_DECODER, "-i", file, "-ss", String(start), "-t", String(seconds), "-i", soundtrack, "-map", "0:v:0", "-map", "1:a:0",
      ...SECTION_PREVIEW_PICTURE, ...SECTION_PREVIEW_ENCODER, out,
    ];
    await ffmpegAbortable({ args, signal, lowPriority: true });

    return uploadAssetWithSignal({ videoId, releaseId, file: out, signal });
  }
}

async function removePreviews(videoId: number): Promise<void> {
  const rows = await db().select({ assets: videos.assets }).from(videos).where(eq(videos.id, videoId));
  const listed = await listReleaseAssets(videoId);
  const assets = { ...listed, ...rows.at(0)?.assets };
  const names = Object.keys(assets).filter((name) => SECTION_PREVIEW_NAME.test(name)).sort((first, second) => first.localeCompare(second));
  if (names.length) {
    await removeReleaseAssets({ videoId, names, assets });
  }
}

/**
 * Gỡ mọi clip xem trước của video, kể cả clip mồ côi chỉ có trên release. Lỗi hoặc quá giờ chỉ cảnh báo, lượt sau dọn tiếp.
 *
 * @param videoId - Video.
 */
export async function dropSectionPreviews(videoId: number): Promise<void> {
  try {
    const isExpired = await outlives({ work: removePreviews(videoId), limitMs: SECTION_PREVIEW_DROP_TIMEOUT_MS });
    if (isExpired) {
      console.warn(`⚠ Gỡ clip xem trước của video #${videoId} quá giờ — lượt sau dọn tiếp.`);
    }
  } catch (error) {
    console.warn(`⚠ Chưa gỡ hết clip xem trước của video #${videoId}: ${reasonOf(error)}`);
  }
}
