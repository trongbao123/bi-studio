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

interface ShortPublication {
  videoId: number;
  assetId?: number;
  channel: string;
  title: string;
  script: string;
  upload: (reviewedFile: string) => Promise<string>;
}

/** Inspect and upload the same immutable vertical export, independently of the episode's QC. */
export async function publishReviewedShort({ videoId, assetId, channel, title, script, upload }: ShortPublication): Promise<string> {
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
    const [saved] = await db().update(videos)
      .set({ meta: sql`jsonb_set(${videos.meta}, '{shortQc}', ${JSON.stringify(qc)}::jsonb)` })
      .where(and(eq(videos.id, videoId), isNull(videos.youtubeShortId), sql`${videos.assets}->>'short.mp4' = ${String(assetId)}`))
      .returning({ id: videos.id });
    if (!saved) throw new Error("Short đã đăng hoặc bản xuất đã thay đổi trong lúc QC.");
    if (!passesPublicationReview({ qc, assetId, passScore: thresholds.pass })) {
      throw new Error(qcKeptProblems(revision).join("\n") || PUBLICATION_REVIEW_REQUIRED);
    }
    return await upload(file);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
