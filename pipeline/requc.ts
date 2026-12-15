import { usesRadioFormat } from "@/lib/story/visual-format";
import { QcPromptKey } from "@/lib/prompts/enums/QcPromptKey.enum";
import { promptText } from "@/lib/prompts/store";
// requc:<id>[+<id>…] — chạy lại RIÊNG QC AI trên bản xuất đã có (long.mp4 = qc.sourceAssetId), không dựng lại (~4,5h).
// Dùng đúng đường QC và chính sách của lượt dựng: `reviewFinalExport` → `qcDecisionStatus` → `shouldAutoPublish`.
// QC lại vẫn lỗi thì giữ nguyên video. CLI: render.ts "requc:<id>[+<id>…]".
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { publishPolicy } from "@/lib/crew/publish-policy";
import { bindExportQc } from "@/lib/crew/qc-provenance";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { escapeHtml, notify, WEB_URL } from "@/lib/notify";
import { loadSecrets } from "@/lib/secrets";
import { reviewFinalExport, videoQcFromRevision } from "./crew/revision";
import { duration } from "./ffmpeg";
import { publishFromRelease } from "./publish";
import { downloadReleaseAsset } from "./release";
import { shouldAutoPublish } from "./render";
import { parseRequcArg, requcOutcome, requcSkipReason } from "./requc-plan";
import { autoPublishEligible } from "./youtube";

const LONG_ASSET = "long.mp4";
const ERROR_MAX_LENGTH = 2000;

/** QC AI lại cho một video; trả `true` khi đã ghi quyết định mới, `false` khi bỏ qua hoặc giữ nguyên. */
async function requcVideo(videoId: number): Promise<boolean> {
  const [v] = await db().select().from(videos).where(eq(videos.id, videoId));
  if (!v) {
    console.log(`#${videoId}: bỏ qua — không có video`);
    return false;
  }
  const skipReason = requcSkipReason(v);
  if (skipReason) {
    console.log(`#${videoId}: bỏ qua — ${skipReason}`);
    return false;
  }
  const assetId = v.assets[LONG_ASSET];
  const [c] = await db().select().from(chapters).where(eq(chapters.id, v.chapterId));
  const [s] = await db().select().from(series).where(eq(series.id, c.seriesId));
  const channel = s.channel === "lich-su" ? "lich-su" : "chuyen-doi";

  const dir = await mkdtemp(path.join(tmpdir(), `requc-${videoId}-`));
  try {
    const file = path.join(dir, LONG_ASSET);
    await downloadReleaseAsset(assetId, file);
    const seconds = await duration(file);
    const title = v.meta?.title ?? c.title;
    const renderRadio = usesRadioFormat({ visualFormat: v.visualFormat, series: s });
    const context = renderRadio ? `${title}\n${promptText(QcPromptKey.RadioContext)}` : `Kiểm tra lại bản xuất "${title}" (chạy lại QC AI, hình và tiếng giữ nguyên).`;
    const review = await reviewFinalExport({
      videoId, file, channel, cues: [], seconds,
      context,
      policy: await publishPolicy(channel), thresholds: await loadQcThresholds(),
    });
    const outcome = requcOutcome(review);
    if (outcome.kind === "keep") {
      console.log(`#${videoId}: giữ nguyên ${v.status} — ${outcome.reason}`);
      return false;
    }
    const qc = bindExportQc({ qc: videoQcFromRevision(review), assetId, timing: { kind: "export" } });
    const publish = shouldAutoPublish({ onYoutube: false, decision: outcome.decision, eligible: await autoPublishEligible(videoId, qc) });
    // publishAt giữ nguyên: publishToYoutube dùng lại lịch cũ (keepOrNextSlot).
    await db().update(videos).set({
      status: outcome.status, qc, error: outcome.problems.length ? outcome.problems.join("\n").slice(0, ERROR_MAX_LENGTH) : null, updatedAt: new Date(),
      ...(publish ? { uploadStatus: "uploading" as const, uploadError: null } : {}),
    }).where(eq(videos.id, videoId));
    console.log(`✔ QC lại #${videoId}: ${v.status} → ${outcome.status} (QC ${outcome.decision}, điểm ${review.score}, máy ${review.machinePass ? "đạt" : "TRƯỢT"})${publish ? " — đăng theo lịch cũ" : ""}`);
    await notify(`🔎 <b>QC lại #${videoId}</b> · ${outcome.decision} → ${outcome.status}\n${escapeHtml(title)}\n👉 ${WEB_URL}/videos/${videoId}`);
    if (publish) await publishFromRelease(videoId);
    return true;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Chạy lại QC AI lần lượt cho các video của lệnh `requc:`; video lỗi ngoại lệ không chặn video sau, nhưng job thoát đỏ ở cuối. */
export async function requcVideos(arg: string): Promise<void> {
  const ids = parseRequcArg(arg);
  await loadSecrets(true);
  const failed: number[] = [];
  for (const id of ids) {
    try {
      await requcVideo(id);
    } catch (e) {
      failed.push(id);
      console.log(`#${id}: lỗi ${e instanceof Error ? e.message.slice(0, 300) : e}`);
    }
  }
  if (failed.length) throw new Error(`QC lại lỗi ở video ${failed.map((id) => `#${id}`).join(", ")}.`);
}
