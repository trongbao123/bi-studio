"use server";

// Server Actions cho hàng "Chờ duyệt"/"Giữ lại" (spec §8.4, Task 12): chủ kênh bấm "Duyệt đăng"
// (`approveVideo`) hoặc "Trả lại" (`returnVideo`) trên Studio cho video đang `awaiting_approval`/`held`.
// Theo node_modules/next/dist/docs/01-app/02-guides/server-actions.md (AGENTS.md): action là một POST công
// khai, nhận ID rồi tự tra DB (không nhận cả bản ghi từ client), xác thực trạng thái TRƯỚC khi đổi gì.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { videos, type VideoMeta, type VideoQc } from "@/db/schema";
import type { ActionState } from "@/app/actions";
import { QC_CRITERIA, type QcCriterion, type QcIssue } from "@/lib/crew/qc-types";
import { dispatchPublish } from "@/lib/story/videos";

/** Bọc lỗi thành state để form hiện thông báo thay vì trang lỗi trắng (giống `src/app/actions.ts`). */
async function attempt(run: () => Promise<string | void>): Promise<ActionState> {
  try {
    const ok = await run();
    return { ok: ok ?? "Xong." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Status Studio cho người xem tay (§8.4) — `approveVideo`/`returnVideo` chỉ nhận video đang ở đây. */
const PENDING_REVIEW_STATUSES = ["awaiting_approval", "held"] as const;

/** `videos.qc` rỗng (video tạo trước Task 9–12, chưa từng chấm) — dùng làm nền khi `approveVideo`/`returnVideo` cần ghi `qc` mà chưa có bản cũ. */
function emptyQc(): VideoQc {
  const byCriterion = {} as Record<QcCriterion, number | null>;
  for (const criterion of QC_CRITERIA) byCriterion[criterion] = null;
  return { score: null, decision: "held", byCriterion, aiCoverage: 0, rounds: 0, issues: [] };
}

/**
 * Chủ kênh duyệt đăng một video đang `awaiting_approval`/`held` (§8.4): đổi quyết định QC thành `publish`,
 * đặt `ready` + giữ chỗ `uploading` (atomic, giống `retryPublishAction`), rồi chạy đường đăng hiện có
 * (`dispatchPublish` → workflow `publish.yml` → `pipeline/publish.ts` tải release lên YouTube).
 */
export async function approveVideo(videoId: number): Promise<ActionState> {
  return attempt(async () => {
    const [v] = await db().select({ qc: videos.qc }).from(videos).where(eq(videos.id, videoId));
    if (!v) throw new Error(`Không có video #${videoId}.`);
    const qc: VideoQc = { ...(v.qc ?? emptyQc()), decision: "publish" };
    const claimed = await db()
      .update(videos)
      .set({ status: "ready", qc, uploadStatus: "uploading", uploadError: null, error: null, updatedAt: new Date() })
      .where(and(eq(videos.id, videoId), inArray(videos.status, PENDING_REVIEW_STATUSES), isNull(videos.youtubeVideoId), inArray(videos.uploadStatus, ["none", "failed"])))
      .returning({ id: videos.id });
    if (!claimed.length) throw new Error("Không duyệt được: video không ở hàng chờ duyệt/giữ lại, đang đăng, hoặc đã có trên YouTube.");
    const fail = (msg: string) => db().update(videos).set({ uploadStatus: "failed", uploadError: msg }).where(eq(videos.id, videoId));
    try {
      if (!(await dispatchPublish(videoId))) {
        await fail("Chưa cấu hình GH_TOKEN/GH_REPO trên Vercel — không gọi được GitHub Actions.");
        throw new Error("Chưa cấu hình GH_TOKEN/GH_REPO trên Vercel.");
      }
    } catch (e) {
      await fail(e instanceof Error ? e.message : String(e));
      throw e;
    }
    revalidatePath("/videos", "layout");
    return "Đã duyệt — đang đăng lên YouTube…";
  });
}

/**
 * Chủ kênh trả lại một video đang `awaiting_approval`/`held` (§8.4) kèm ghi chú: ghi chú thành một lỗi QC
 * `major` (tiêu chí `pacing` — không định vị được giây/shot cụ thể từ ghi chú tay, chỉ Film Editor mới suy
 * được), đưa video về `queued` kèm `meta.qcReturn` để lượt render tới (`revise:<id>`, `pipeline/render.ts`)
 * đọc lại và nhắc QC AI chú ý đúng chỗ bị trả.
 */
export async function returnVideo(videoId: number, note: string): Promise<ActionState> {
  return attempt(async () => {
    const trimmed = note.trim();
    if (!trimmed) throw new Error("Cần ghi chú lý do trả lại.");
    const [v] = await db().select({ qc: videos.qc, meta: videos.meta }).from(videos).where(eq(videos.id, videoId));
    if (!v) throw new Error(`Không có video #${videoId}.`);
    // Video đang awaiting_approval/held ĐÃ render xong một lần (meta do vai SEO ghi) — thiếu `meta` là dữ liệu
    // hỏng (chưa từng dựng xong mà sao có status chờ duyệt), báo rõ thay vì ghi `qcReturn` đè lên object rỗng.
    if (!v.meta) throw new Error(`Video #${videoId} chưa có meta — dữ liệu không hợp lệ cho trạng thái hiện tại.`);
    const issue: QcIssue = { at: 0, until: 0, criterion: "pacing", severity: "major", note: trimmed, suggestion: trimmed };
    const base = v.qc ?? emptyQc();
    const qc: VideoQc = { ...base, issues: [...base.issues, issue] };
    const meta: VideoMeta = { ...v.meta, qcReturn: { note: trimmed } };
    const claimed = await db()
      .update(videos)
      .set({ status: "queued", qc, meta, error: null, updatedAt: new Date() })
      .where(and(eq(videos.id, videoId), inArray(videos.status, PENDING_REVIEW_STATUSES)))
      .returning({ id: videos.id });
    if (!claimed.length) throw new Error("Không trả lại được: video không ở hàng chờ duyệt/giữ lại.");
    revalidatePath("/videos", "layout");
    return "Đã trả lại — vòng sửa tiếp theo sẽ chạy lại với ghi chú này.";
  });
}
