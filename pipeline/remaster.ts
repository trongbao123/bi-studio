// remaster:<id> — chặn đỉnh tiếng của video ĐÃ dựng mà không dựng lại hình (#10013: đỉnh +2,5 dBTP trượt QC máy).
// Tải long.mp4 từ release → hạ 48 kHz + alimiter + mờ vào (đã chuẩn hoá độ to nên KHÔNG loudnorm lại) → remux `-c:v copy`
// → thay asset → gắn QC mới vào đúng asset mới → chạy lại QC → ghi trạng thái theo quyết định QC. CLI: render.ts "remaster:<id>".
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { publishPolicy } from "@/lib/crew/publish-policy";
import { bindExportQc } from "@/lib/crew/qc-provenance";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { usesRadioFormat } from "@/lib/story/visual-format";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import { loadSecrets } from "@/lib/secrets";
import { exportPeakGuard } from "./audio-limits";
import { qcDecisionStatus, qcKeptProblems } from "./crew/qc-outcome";
import { reviewFinalExport, videoQcFromRevision } from "./crew/revision";
import { duration, ffmpeg } from "./ffmpeg";
import { metadataHold } from "./life-meta-hold";
import { radioQcContext } from "./radio-qc-context";
import { canonicalLongAssetName, downloadReleaseAsset, ensureRelease, uploadAsset } from "./release";
import { DETECTIVE_PIPELINE_MESSAGE, isDetectiveStory } from "@/lib/detective/detective-story";
import { FOOTBALL_CHANNEL_KEY, isFootballStory } from "@/lib/football/football-story";

const LONG_ASSET = "long.mp4";
const DURATION_TOLERANCE_SECONDS = 0.5;
const AUDIO_BITRATE = "160k";

/** Đối số ffmpeg remux: giữ nguyên hình (`-c:v copy`), chỉ mã hoá lại tiếng qua chuỗi chặn đỉnh. */
export function remasterArgs(input: string, out: string): string[] {
  return ["-i", input, "-map", "0:v", "-map", "0:a", "-c:v", "copy", "-af", exportPeakGuard(), "-c:a", "aac", "-b:a", AUDIO_BITRATE, "-movflags", "+faststart", out];
}

/** Remaster tiếng video chưa đăng: thay `long.mp4` bằng bản chặn đỉnh, QC lại và ghi trạng thái theo quyết định QC. Ném lỗi nếu video đã lên YouTube, thiếu asset hoặc remaster lệch độ dài. */
export async function remasterVideo(videoId: number): Promise<void> {
  await loadSecrets(true);
  const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
  if (!v) throw new Error(`Không có video #${videoId}.`);
  if (v.youtubeVideoId) throw new Error(`Video #${videoId} đã có trên YouTube — remaster chỉ cho bản chưa đăng.`);
  const assetId = v.assets[LONG_ASSET];
  if (!assetId) throw new Error(`Video #${videoId} chưa có ${LONG_ASSET} trên release.`);
  const [c] = await db().select().from(chapters).where(eq(chapters.id, v.chapterId));
  const [s] = await db().select().from(series).where(eq(series.id, c.seriesId));
  if (isDetectiveStory(s)) {
    throw new Error(`Video #${videoId}: ${DETECTIVE_PIPELINE_MESSAGE}`);
  }

  const channel = s.channel === "lich-su" ? "lich-su" : "chuyen-doi";
  const policyChannel = isFootballStory(s) ? FOOTBALL_CHANNEL_KEY : channel;

  const dir = await mkdtemp(path.join(tmpdir(), `remaster-${videoId}-`));
  try {
    const source = path.join(dir, "source.mp4");
    const out = path.join(dir, LONG_ASSET);
    await downloadReleaseAsset(assetId, source);
    const before = await duration(source);
    await ffmpeg(remasterArgs(source, out));
    const seconds = await duration(out);
    if (Math.abs(seconds - before) > DURATION_TOLERANCE_SECONDS) throw new Error(`Remaster làm lệch độ dài: ${before.toFixed(1)}s → ${seconds.toFixed(1)}s.`);

    const radio = usesRadioFormat({ visualFormat: v.visualFormat, series: s });
    const title = v.meta?.title ?? c.title;
    const returnNote = v.meta?.qcReturn?.note;
    const context = radio ? radioQcContext({ title, returnNote }) : `Kiểm tra lại bản xuất "${title}" sau khi chặn đỉnh tiếng (hình giữ nguyên).`;
    const review = await reviewFinalExport({
      videoId, file: out, channel, cues: [], seconds,
      radio,
      context,
      policy: await publishPolicy(policyChannel), thresholds: await loadQcThresholds(),
    });
    const releaseId = await ensureRelease(videoId, false);
    // Bản dài có thể đang cất dưới tên edit-export-*/owner-revision-* (cùng id với long.mp4): thay đúng khoá đó, rồi trỏ long.mp4 sang id mới.
    const assetName = canonicalLongAssetName(v.assets);
    const newAssetId = await uploadAsset(videoId, releaseId, out, assetName);
    if (!newAssetId) throw new Error("Chưa lưu được bản remaster lên release.");
    if (assetName !== LONG_ASSET) await db().update(videos).set({ assets: sql`${videos.assets} || ${JSON.stringify({ [LONG_ASSET]: newAssetId })}::jsonb` }).where(eq(videos.id, videoId));
    const qc = bindExportQc({ qc: videoQcFromRevision(review), assetId: newAssetId, timing: { kind: "export" } });
    const metadataIssues = v.meta?.metadataIssues;
    const keptProblems = qcKeptProblems(review);
    const gate = metadataHold({ decision: review.decision, issues: metadataIssues, problems: keptProblems });
    const { problems } = gate;
    const error = problems.length ? problems.join("\n").slice(0, 2000) : null;
    const status = qcDecisionStatus(gate.decision);
    await db().update(videos).set({
      status, qc, durationSec: Math.round(seconds), error, updatedAt: new Date(),
    }).where(eq(videos.id, videoId));
    console.log(`✔ Remaster #${videoId}: asset ${assetId} → ${newAssetId}, QC ${review.decision}, máy ${review.machinePass ? "đạt" : "TRƯỢT"}`);
    await notify(`🔊 <b>Remaster tiếng #${videoId}</b> · QC ${review.decision}\n${escapeHtml(v.meta?.title ?? c.title)}\n👉 ${WEB_URL}/videos/${videoId}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
