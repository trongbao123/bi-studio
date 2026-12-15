import { validateRadioSpeech } from "./speech";
import { RadioEditConflict } from "./storage-error";
import { RadioJobStatus } from "@/lib/radio-editor/enums/RadioJobStatus.enum";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs } from "@/db/schema";
import { dispatchCommand } from "@/lib/story/videos";
import type { RadioSuggestionRequest } from "./storage-types";

/** Phân biệt job gợi ý với job sửa hoặc dựng tự động. */
export const RADIO_SUGGESTION_WORKER = "studio-radio-line";

/** Vai chịu trách nhiệm biên tập lời kể. */
const SUGGESTION_ROLE = "script-editor";

/** Workflow của repo hết hạn sau 355 phút; chừa thời gian cập nhật trạng thái cuối. */
const SUGGESTION_LEASE_MS = 21_600_000;

/** Đủ để runner tạo gợi ý độc lập với các chỉnh sửa đến sau. */
export interface RadioSuggestionSnapshot extends RadioSuggestionRequest {
  /** Lời có hiệu lực tại revision đã chọn. */
  speech: string;
  /** Độ dài cue đã kiểm trong bản nguồn. */
  cueSeconds?: number;
  /** Chỉ xuất hiện sau khi runner hoàn tất. */
  suggestion?: string;
}

/** Job cũ chưa lưu thời lượng. Chỉ tra lại trên đúng bản nguồn và đoạn đã ghi trong job. */
export async function suggestionCueSeconds(snapshot: RadioSuggestionSnapshot) {
  if (snapshot.cueSeconds !== undefined) return snapshot.cueSeconds;

  const { loadRadioEditorSource } = await import("./read");
  const source = await loadRadioEditorSource(snapshot.videoId);
  if (!source || source.sourceAssetId !== snapshot.sourceAssetId) throw new RadioEditConflict("Bản nguồn đã thay đổi.");

  const cue = source.cues.find(item => item.index === snapshot.cueIndex && item.segmentIndex === snapshot.segmentIndex);
  if (!cue) throw new RadioEditConflict("Câu đã chọn không thuộc đoạn này.");

  return cue.end - cue.start;
}

/** Các lượt nhấn lại trong cùng revision dùng chung một job hoặc gợi ý đã xong. */
export async function recordRadioSuggestion(connection: ReturnType<typeof db>, snapshot: RadioSuggestionSnapshot) {
  const expired = new Date(Date.now() - SUGGESTION_LEASE_MS);
  await connection.update(crewJobs).set({ status: RadioJobStatus.Failed, finishedAt: new Date(), summary: "Lượt tạo gợi ý đã hết hạn" })
    .where(and(eq(crewJobs.videoId, snapshot.videoId), eq(crewJobs.model, RADIO_SUGGESTION_WORKER),
      inArray(crewJobs.status, [RadioJobStatus.Queued, RadioJobStatus.Running]), lt(crewJobs.startedAt, expired)));

  const [existing] = await connection.select({ jobId: crewJobs.id }).from(crewJobs).where(and(
    eq(crewJobs.videoId, snapshot.videoId), eq(crewJobs.model, RADIO_SUGGESTION_WORKER), eq(crewJobs.attempt, snapshot.revision),
    sql`${crewJobs.output} @> ${JSON.stringify(snapshot)}::jsonb`, inArray(crewJobs.status, [RadioJobStatus.Running, RadioJobStatus.Done, RadioJobStatus.Queued]),
  )).orderBy(desc(crewJobs.id)).limit(1);
  if (existing) return { ...existing, dispatch: false };

  const [job] = await connection.insert(crewJobs).values({
    videoId: snapshot.videoId, role: SUGGESTION_ROLE, model: RADIO_SUGGESTION_WORKER, status: RadioJobStatus.Queued,
    attempt: snapshot.revision, output: snapshot, startedAt: new Date(), summary: "Chờ viết gợi ý cho câu đã chọn",
  }).returning({ jobId: crewJobs.id });

  return { ...job, dispatch: true };
}

/** Chỉ ID của job đi qua workflow dispatch. */
export async function dispatchRadioSuggestion(jobId: number) {
  try {
    const accepted = await dispatchCommand(`radiosuggest:${jobId}`);
    if (!accepted) throw new Error("Chưa cấu hình runner.");
  } catch (error) {
    await db().update(crewJobs).set({ status: RadioJobStatus.Failed, finishedAt: new Date(), summary: "Runner chưa xác nhận lượt gợi ý" })
      .where(and(eq(crewJobs.id, jobId), eq(crewJobs.status, RadioJobStatus.Queued)));
    throw error;
  }
}

/** Giới hạn quyền đọc trong đúng video và đúng loại job. */
interface RadioSuggestionSelection {
  /** Video đang được người dùng mở. */
  videoId: number;
  /** ID của job viết gợi ý. */
  jobId: number;
}

/** Chỉ trả câu đã hoàn tất, không gửi nội dung nguồn, log hay thông tin provider. */
export async function readRadioSuggestion(selection: RadioSuggestionSelection) {
  const [job] = await db().select({ status: crewJobs.status, output: crewJobs.output, summary: crewJobs.summary }).from(crewJobs)
    .where(and(eq(crewJobs.id, selection.jobId), eq(crewJobs.videoId, selection.videoId), eq(crewJobs.model, RADIO_SUGGESTION_WORKER)));
  if (!job) throw new RadioEditConflict("Lượt tạo gợi ý chưa thành công.");
  if (job.status === RadioJobStatus.Failed) throw new RadioEditConflict(job.summary ?? "Lượt tạo gợi ý chưa thành công.");
  if (job.status !== RadioJobStatus.Done) return null;

  const snapshot = job.output as RadioSuggestionSnapshot;
  if (!snapshot.suggestion) throw new Error("Runner chưa lưu câu gợi ý.");

  const seconds = await suggestionCueSeconds(snapshot);
  validateRadioSpeech(snapshot.suggestion, seconds);

  return snapshot.suggestion;
}
