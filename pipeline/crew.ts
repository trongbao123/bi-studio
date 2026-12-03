import { eq } from "drizzle-orm";
import { db } from "@/db";
import { crewJobs, type CrewJob, type CrewJobStatus } from "@/db/schema";
import type { CrewRoleId } from "@/lib/crew/roster";

const SUMMARY_MAX_CHARS = 300;
const DEFAULT_OUTPUT_CAP_BYTES = 200_000;

/** Phần giao diện DB mà `CrewRecorder` cần — tách nhỏ để test tiêm bản giả, không cần dựng cả drizzle. */
export type CrewDbClient = Pick<ReturnType<typeof db>, "insert" | "update">;

/** Sản phẩm vai đang làm gắn vào — nullable từng trường vì không phải vai nào cũng có đủ cả 3 (spec §6). */
export type CrewJobCtx = { videoId?: number; chapterId?: number; seriesId?: number; runUrl?: string };

/** Đường dẫn job GitHub Actions đang chạy, để màn Studio bấm vào xem log — dùng chung cho mọi `CrewJobCtx.runUrl`. */
export const runUrl = (): string | undefined =>
  process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : undefined;

/** Kết quả một lượt việc hoàn thành — `done()` ghi vào `crew_jobs`. */
export type CrewJobResult = { summary: string; output?: unknown; score?: number; model?: string };

/** Cắt `summary` còn ≤ 300 ký tự để cột `crew_jobs.summary` luôn là 1 dòng ngắn, không phình bảng. */
function clampSummary(summary: string): string {
  return summary.length > SUMMARY_MAX_CHARS ? summary.slice(0, SUMMARY_MAX_CHARS) : summary;
}

/**
 * Giữ `output` (EDL, verdict QC…) trong giới hạn `maxBytes` của cột jsonb — quá giới hạn thì thay bằng
 * dấu vết `{ truncated, bytes }` để biết đã có dữ liệu nhưng không lưu hết, tránh phình bảng/chậm truy vấn.
 * Không ném dù `output` không serialize được (circular, BigInt…) — lỗi ghi `crew_jobs` chỉ cảnh báo, không làm hỏng lượt việc.
 */
export function capOutput(output: unknown, maxBytes: number = DEFAULT_OUTPUT_CAP_BYTES): unknown { // clean-scan-allow: chữ ký do brief chốt verbatim, đổi tên phá hợp đồng
  let json: string;
  try {
    json = JSON.stringify(output) ?? "";
  } catch {
    return { truncated: true, unserializable: true };
  }
  const bytes = Buffer.byteLength(json, "utf8");
  if (bytes <= maxBytes) return output;
  return { truncated: true, bytes };
}

/** Cập nhật một dòng `crew_jobs` đã có — lỗi DB chỉ cảnh báo (`Tracker`), không ném để không làm hỏng lượt việc đang chạy. */
async function updateCrewJob(dbClient: () => CrewDbClient, id: number, role: CrewRoleId, patch: Partial<CrewJob>): Promise<void> {
  try {
    await dbClient().update(crewJobs).set(patch).where(eq(crewJobs.id, id));
  } catch (e) {
    console.warn(`⚠ Không ghi được crew_jobs (${role}):`, e instanceof Error ? e.message : e);
  }
}

/** Tay cầm một lượt việc đang chạy — trả về từ `CrewRecorder.start`, đóng lượt bằng đúng 1 trong 4 cách. */
export class CrewJobHandle {
  constructor(
    private readonly dbClient: () => CrewDbClient,
    private readonly role: CrewRoleId,
    private readonly id: number | null,
  ) {}

  /** Return the audit ID only when the start was persisted. */
  get recordedId(): number | null {
    return this.id;
  }

  private close(patch: Omit<Partial<CrewJob>, "finishedAt">): Promise<void> {
    if (this.id == null) return Promise.resolve();
    return updateCrewJob(this.dbClient, this.id, this.role, { ...patch, finishedAt: new Date() });
  }

  /** Vai làm xong — ghi tóm tắt, điểm (nếu có chấm) và AI thật sự đã làm. */
  done(outcome: CrewJobResult): Promise<void> {
    return this.close({
      status: "done",
      summary: clampSummary(outcome.summary),
      output: outcome.output !== undefined ? capOutput(outcome.output) : undefined,
      score: outcome.score,
      model: outcome.model,
    });
  }

  /** Vai sau trả việc về (không đạt chuẩn nghiệm thu) — ghi lý do vào `summary`. */
  returned(reason: string, output?: unknown): Promise<void> {
    return this.close({ status: "returned", summary: clampSummary(reason), output: output === undefined ? undefined : capOutput(output) });
  }

  /** Vai lỗi giữa chừng (quota, crash) — ghi message lỗi vào `summary`. */
  fail(err: unknown, output?: unknown): Promise<void> {
    return this.close({
      status: "failed",
      summary: clampSummary(err instanceof Error ? err.message : String(err)),
      output: output === undefined ? undefined : capOutput(output),
    });
  }

  /** Vai bị bỏ qua có chủ đích (vd quota cạn, vai optional tắt) — ghi lý do vào `summary`. */
  skip(reason: string): Promise<void> {
    return this.close({ status: "skipped", summary: clampSummary(reason) });
  }
}

/**
 * Ghi "ai làm gì, tới đâu" cho mỗi vai đoàn phim vào `crew_jobs` (spec §6) — song song với `Tracker` cũ
 * (màn flow không vỡ). DB tiêm qua constructor để test thay bản giả; lỗi DB chỉ cảnh báo, không làm hỏng lượt việc.
 */
export class CrewRecorder {
  constructor(private readonly dbClient: () => CrewDbClient = db) {}

  /** Mở một lượt việc mới: ghi `running` + `started_at`, trả tay cầm để đóng lượt sau. */
  async start(role: CrewRoleId, ctx: CrewJobCtx, attempt = 1): Promise<CrewJobHandle> {
    const status: CrewJobStatus = "running";
    try {
      const [row] = await this.dbClient()
        .insert(crewJobs)
        .values({
          role,
          status,
          attempt,
          videoId: ctx.videoId,
          chapterId: ctx.chapterId,
          seriesId: ctx.seriesId,
          runUrl: ctx.runUrl,
          startedAt: new Date(),
        })
        .returning({ id: crewJobs.id });
      return new CrewJobHandle(this.dbClient, role, row.id);
    } catch (e) {
      console.warn(`⚠ Không ghi được crew_jobs (${role}):`, e instanceof Error ? e.message : e);
      return new CrewJobHandle(this.dbClient, role, null);
    }
  }
}

/** Toàn bộ lượt việc của một video, theo thứ tự bắt đầu — Studio dùng để hiện dòng công việc theo người (spec §10). */
export async function crewJobsFor(videoId: number): Promise<CrewJob[]> {
  return db().select().from(crewJobs).where(eq(crewJobs.videoId, videoId)).orderBy(crewJobs.startedAt, crewJobs.id);
}
