// Chuẩn bị bù Short highlight cho video chuyện đời cũ đã công khai (chưa có Short đi kèm).
//   tsx pipeline/life-short-backfill.ts [--dry-run] [--ids=10093,10091]   (mặc định: PRIORITY_IDS)
// Với từng video: dựng phụ đề theo dòng thời gian long.mp4 từ lời đọc các cảnh + khoảng lặng narration, lưu vào
// meta.exportCaptions, rồi xếp companionShort (legacyPublic) vào hàng đợi. Việc chọn đoạn + dựng + đăng do
// resumeCompanionShorts trong lượt daily làm (tối đa BACKFILL_PER_RUN video gốc mỗi lượt). Script không gọi AI, không đăng YouTube.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { duration, ffmpegLog } from "./ffmpeg";
import { legacyCues, measureBodyOffset, type LegacyScene } from "./life-short-cues";
import { queueCompanion } from "./companion-short";
import { downloadReleaseAsset, signedAssetUrl } from "./release";
import { parseSilenceMids, type Cue } from "./text";
import { exitWhenUsageSettled } from "@/lib/ai/job-usage";
import { loadPromptPack } from "@/lib/prompts/store";

/**
 * Danh sách mặc định, theo thứ tự lượt xem (video đang có view đi trước). Không tự quét kênh vì các hàng chương cũ (#1–#6)
 * dùng chung youtubeVideoId với tập gộp. 10073 đã có Short riêng: highlight đầu tiên sẽ ghi đè youtubeShortId nên bỏ.
 */
const PRIORITY_IDS = [10093, 10091, 10090, 10089, 10092, 21];
const PREVIEW_AROUND_SECONDS = 300;
const PREVIEW_CUES = 5;

type Row = typeof videos.$inferSelect;

interface Plan {
  offset: number;
  cues: Cue[];
  longAssetId: number;
}

function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

async function eligibleVideos(only: number[]): Promise<Row[]> {
  const rows = await db().select({ video: videos }).from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(
      eq(series.channel, "chuyen-doi"), eq(videos.status, "published"), isNotNull(videos.youtubeVideoId), isNull(videos.youtubeShortId),
      sql`${videos.meta}->'companionShort' IS NULL`, sql`${videos.meta}->'yt'->>'privacy' = 'public'`,
      inArray(videos.id, only),
    ));
  return rows.map(({ video }) => video).sort((a, b) => only.indexOf(a.id) - only.indexOf(b.id));
}

/** Độ dài long.mp4 đọc thẳng từ link tải có chữ ký (chỉ cần phần đầu file); không có link thì tải cả file. */
async function longSecondsOf(video: Row, dir: string): Promise<number> {
  const url = await signedAssetUrl(video.id, "long.mp4").catch(() => null);
  if (url) {
    const seconds = await duration(url).catch(() => Number.NaN);
    if (Number.isFinite(seconds)) return seconds;
  }
  const file = path.join(dir, "long.mp4");
  await downloadReleaseAsset(video.assets["long.mp4"], file);
  return duration(file);
}

async function planVideo(video: Row, dir: string): Promise<Plan | string> {
  const longAssetId = video.assets["long.mp4"];
  const narrationAssetId = video.assets["narration.m4a"];
  const scenes: LegacyScene[] = (video.progress.scenes?.long ?? []).map(({ end, text }) => ({ end, text }));
  if (!longAssetId || !narrationAssetId || !scenes.length) return "thiếu long.mp4 / narration.m4a / cảnh";
  const narration = path.join(dir, "narration.m4a");
  await downloadReleaseAsset(narrationAssetId, narration);
  const narrationSeconds = await duration(narration);
  const offset = measureBodyOffset({ longSeconds: await longSecondsOf(video, dir), narrationSeconds, lastSceneEnd: scenes[scenes.length - 1].end });
  if (!offset.ok) return offset.reason;
  const pauses = parseSilenceMids(await ffmpegLog(["-i", narration, "-af", "silencedetect=noise=-35dB:d=0.18", "-f", "null", "-"]));
  return { offset: offset.seconds, cues: legacyCues({ scenes, pauses, offset: offset.seconds }), longAssetId };
}

function printPreview(plan: Plan): void {
  const first = plan.cues.findIndex((cue) => cue.end >= PREVIEW_AROUND_SECONDS);
  const from = Math.max(0, first - Math.floor(PREVIEW_CUES / 2));
  console.log(`  offset ${plan.offset.toFixed(2)}s · ${plan.cues.length} cue · kết thúc ${plan.cues.at(-1)?.end.toFixed(1)}s`);
  for (const cue of plan.cues.slice(from, from + PREVIEW_CUES)) {
    console.log(`    [${cue.start.toFixed(2)}–${cue.end.toFixed(2)}] ${cue.text}`);
  }
}

/** Ghi một lần, chỉ khi video chưa có companion và long.mp4 vẫn đúng bản đã đo. */
async function queueLegacyCompanion(video: Row, plan: Plan): Promise<boolean> {
  const companion = { ...queueCompanion(plan.longAssetId, video.youtubeVideoId!, video.meta?.tags), legacyPublic: true };
  const patch = JSON.stringify({ exportCaptions: { assetId: plan.longAssetId, cues: plan.cues }, companionShort: companion });
  const updated = await db().update(videos)
    .set({ meta: sql`coalesce(${videos.meta}, '{}'::jsonb) || ${patch}::jsonb`, updatedAt: new Date() })
    .where(and(eq(videos.id, video.id), sql`${videos.meta}->'companionShort' IS NULL`, sql`${videos.assets}->>'long.mp4' = ${String(plan.longAssetId)}`))
    .returning({ id: videos.id });
  return updated.length === 1;
}

async function main(): Promise<void> {
  await loadPromptPack();
  const dryRun = process.argv.includes("--dry-run");
  const ids = argValue("ids")?.split(",").map(Number).filter(Number.isSafeInteger) ?? PRIORITY_IDS;
  const candidates = await eligibleVideos(ids);
  console.log(`${dryRun ? "[dry-run] " : ""}${candidates.length} video đủ điều kiện: ${candidates.map((video) => video.id).join(", ")}`);
  let skipped = 0;
  for (const video of candidates) {
    console.log(`#${video.id} youtu.be/${video.youtubeVideoId}`);
    const dir = await mkdtemp(path.join(tmpdir(), `life-short-${video.id}-`));
    try {
      const plan = await planVideo(video, dir);
      if (typeof plan === "string") {
        skipped++;
        console.warn(`  ⚠ Bỏ #${video.id}: ${plan}`);
        continue;
      }
      printPreview(plan);
      if (dryRun) continue;
      console.log((await queueLegacyCompanion(video, plan)) ? "  Đã xếp hàng companionShort" : "  ⚠ Video đã đổi trong lúc xử lý — bỏ qua");
    } catch (error) {
      skipped++;
      console.warn(`  ⚠ Bỏ #${video.id}: ${error instanceof Error ? error.message : error}`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  console.log(`Xong. Bỏ ${skipped}/${candidates.length} video.`);
}

// CLI: import module này (test) không tự chạy.
if (process.argv[1]?.endsWith("life-short-backfill.ts")) main().then(() => exitWhenUsageSettled(0), (error) => { console.error(error); return exitWhenUsageSettled(1); });
