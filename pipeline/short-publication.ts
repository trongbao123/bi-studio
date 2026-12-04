import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { videos } from "@/db/schema";
import { bindExportQc } from "@/lib/crew/qc-provenance";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { publishPolicy } from "@/lib/crew/publish-policy";
import { passesPublicationReview, PUBLICATION_REVIEW_REQUIRED } from "@/lib/crew/publish-evidence";
import { reviewFinalExport, videoQcFromRevision } from "./crew/revision";
import { qcKeptProblems } from "./crew/qc-outcome";
import { duration } from "./ffmpeg";
import { downloadReleaseAsset } from "./release";

export class ShortReviewHeld extends Error {}

interface ShortPublication {
  videoId: number;
  assetId?: number;
  channel: string;
  title: string;
  script: string;
  companion?: { index: number; sourceAssetId: number; claim: string };
  upload: (reviewedFile: string) => Promise<string>;
}

/** Inspect and upload the same immutable vertical export, independently of the episode's QC. */
export async function publishReviewedShort({ videoId, assetId, channel, title, script, companion, upload }: ShortPublication): Promise<string> {
  if (!assetId) throw new Error("Short chưa có bản xuất trong kho để QC.");
  const stage = await mkdtemp(path.join(tmpdir(), `qc-short-${videoId}-`));
  try {
    const file = path.join(stage, "short.mp4");
    await downloadReleaseAsset(assetId, file);
    const reviewChannel = channel === "lich-su" ? channel : "chuyen-doi";
    const thresholds = await loadQcThresholds();
    const revision = await reviewFinalExport({
      file, videoId, channel: reviewChannel, seconds: await duration(file), cues: [],
      context: `YouTube Short · ${channel} · ${title}\nLời đọc dự kiến: ${script}`,
      policy: await publishPolicy(reviewChannel), thresholds,
    });
    const qc = bindExportQc({ qc: videoQcFromRevision(revision), assetId, timing: { kind: "export" } });
    const assetName = companion ? `short-${companion.index + 1}.mp4` : "short.mp4";
    const qcKey = companion ? `companionQc${companion.index + 1}` : "shortQc";
    const qcJson = JSON.stringify(qc);
    const [saved] = await db().update(videos)
      .set({ meta: sql`${videos.meta} || jsonb_build_object(${qcKey}::text, ${qcJson}::jsonb)` })
      .where(and(eq(videos.id, videoId), sql`${videos.assets}->>${assetName} = ${String(assetId)}`,
        companion ? sql`${videos.assets}->>'long.mp4' = ${String(companion.sourceAssetId)}
          AND ${videos.meta}->'companionShort'->>'claim' = ${companion.claim}
          AND ${videos.meta}->'companionShort'->'clips'->${companion.index}::int->>'status' = 'queued'`
          : isNull(videos.youtubeShortId)))
      .returning({ id: videos.id });
    if (!saved) throw new Error("Short đã đăng hoặc bản xuất đã thay đổi trong lúc QC.");
    if (!passesPublicationReview({ qc, assetId, passScore: thresholds.pass })) {
      throw new ShortReviewHeld(qcKeptProblems(revision).join("\n") || PUBLICATION_REVIEW_REQUIRED);
    }
    return await upload(file);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
