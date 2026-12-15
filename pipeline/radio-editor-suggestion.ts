import { RadioEditConflict } from "@/lib/radio-editor/storage-error";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs } from "@/db/schema";
import { suggestRadioSpeech } from "@/lib/radio-editor/storage-ai";
import { suggestionCueSeconds, RADIO_SUGGESTION_WORKER, type RadioSuggestionSnapshot } from "@/lib/radio-editor/storage-suggestion";

/** Chỉ runner giành được job đang chờ mới được gọi tuyến AI của Studio. */
export async function runRadioSuggestion(jobId: number) {
  const [job] = await db().update(crewJobs).set({ status: RadioJobStatus.Running, startedAt: new Date() })
    .where(and(eq(crewJobs.id, jobId), eq(crewJobs.model, RADIO_SUGGESTION_WORKER), eq(crewJobs.status, RadioJobStatus.Queued)))
    .returning({ snapshot: crewJobs.output });
  if (!job) return;

  try {
    const snapshot = job.snapshot as RadioSuggestionSnapshot;
    const seconds = await suggestionCueSeconds(snapshot);
    const suggestion = await suggestRadioSpeech(snapshot.speech, seconds);
    await db().update(crewJobs).set({
      status: RadioJobStatus.Done, finishedAt: new Date(), output: { ...snapshot, suggestion }, summary: "Đã có gợi ý để chủ kênh xét",
    }).where(and(eq(crewJobs.id, jobId), eq(crewJobs.status, RadioJobStatus.Running)));
  } catch (error) {
    const failure = error instanceof RadioEditConflict ? error.message : "Chưa thể lấy gợi ý từ AI.";
    await db().update(crewJobs).set({ status: RadioJobStatus.Failed, finishedAt: new Date(), summary: failure }).where(and(eq(crewJobs.id, jobId), eq(crewJobs.status, RadioJobStatus.Running)));
    throw new Error(failure);
  }
}
