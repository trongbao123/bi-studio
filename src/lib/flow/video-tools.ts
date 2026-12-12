import type { Video } from "@/db/schema";
import type { StatusView } from "@/lib/settings-status";
import type { RewriteProgress } from "@/lib/story/rewrite-state";

export type VideoToolId = "requc" | "rerender" | "lifethumbs" | "retitle" | "doctorscore" | "liferewrite" | "lifecleanup" | "unlock";

/** Phần của một video mà quyết định hiện nút công cụ cần xét. */
export type VideoToolInput = {
  status: Video["status"];
  uploadStatus: Video["uploadStatus"];
  youtubeVideoId: string | null;
  /** `meta.slimRewriting`: truyện đang được viết lại, render hoãn nhận video. */
  slimRewriting: boolean;
  /** `meta.pendingAssetCleanup`: truyện mới đã viết nhưng ảnh/giọng truyện cũ chưa xoá xong. */
  pendingAssetCleanup: boolean;
  /** Tiến độ viết lại truyện (chỉ cần khi còn `pendingAssetCleanup`); null = chưa biết, coi như đang chạy. */
  rewriteProgress: RewriteProgress | null;
  /** Truyện thuộc kênh chuyện đời (chỉ kênh này có lệnh làm lại thumbnail/tiêu đề). */
  life: boolean;
};

const QC_RERUN_STATUSES: readonly Video["status"][] = ["awaiting_approval", "held"];
const RERENDER_STATUSES: readonly Video["status"][] = ["queued", "ready", "failed", "held", "awaiting_approval"];
const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;

const COMMAND_BUILDERS: Record<Exclude<VideoToolId, "unlock" | "rerender">, (ids: { videoId: number; chapterId: number }) => string> = {
  requc: ({ videoId }) => `requc:${videoId}`,
  lifethumbs: ({ videoId }) => `lifethumbs:${videoId}`,
  retitle: ({ videoId }) => `retitle:${videoId}`,
  doctorscore: ({ chapterId }) => `doctorscore:${chapterId}`,
  /** "!" ép viết lại cả video đã dựng dở (pipeline/render.ts, nhánh liferewrite). */
  liferewrite: ({ videoId }) => `liferewrite:!${videoId}`,
  /** Chạy lại riêng bước dọn ảnh cũ sau liferewrite (pipeline/life-rewrite.ts:cleanupLifeAssets). */
  lifecleanup: ({ videoId }) => `lifecleanup:${videoId}`,
};

function canRerunQc({ status, youtubeVideoId }: VideoToolInput): boolean {
  return !youtubeVideoId && QC_RERUN_STATUSES.includes(status);
}

function canRerender({ status, uploadStatus, youtubeVideoId }: VideoToolInput): boolean {
  return !youtubeVideoId && uploadStatus !== "uploading" && RERENDER_STATUSES.includes(status);
}

function canRedoLifeAssets({ status, life }: VideoToolInput): boolean {
  return life && status !== "rendering";
}

/** Lý do hiển thị/ném lỗi khi `canRewriteLifeStory` trả false. */
export const REWRITE_UNAVAILABLE_MESSAGE = "Chỉ viết lại được khi video đang chờ dựng (chưa dựng, chưa đăng YouTube, chưa bị khoá viết lại).";

/**
 * Một nơi quyết định "Viết lại truyện" có dùng được không — trang video, tờ duyệt, trang chương và server action cùng gọi.
 * Khớp pipeline/life-rewrite.ts: chỉ video chuyện đời đang `queued`, chưa lên YouTube, chưa bị khoá viết lại. Riêng ca còn cờ dọn ảnh cũ mà lượt viết đã chết (`stalled`) vẫn cho viết lại để thoát kẹt.
 */
export function canRewriteLifeStory({ status, youtubeVideoId, slimRewriting, pendingAssetCleanup, rewriteProgress, life }: Pick<VideoToolInput, "status" | "youtubeVideoId" | "slimRewriting" | "pendingAssetCleanup" | "rewriteProgress" | "life">): boolean {
  if (!life || status !== "queued" || youtubeVideoId) return false;
  if (pendingAssetCleanup) return rewriteProgress === "stalled";
  return !slimRewriting;
}

/** Trạng thái video còn cờ dọn ảnh cũ: theo tiến độ viết khi video còn dùng được; `orphan` = cờ treo trên video không queued/đã đăng/không phải chuyện đời. */
export type PendingCleanupView = "none" | RewriteProgress | "orphan";

/** Quyết định MỘT chỗ cho nút Dọn ảnh cũ, nút Viết lại truyện (ca kẹt), khối "Đang viết lại" và ghi chú cờ treo. */
export function pendingCleanupView({ pendingAssetCleanup, status, youtubeVideoId, life, rewriteProgress }: Pick<VideoToolInput, "pendingAssetCleanup" | "status" | "youtubeVideoId" | "life" | "rewriteProgress">): PendingCleanupView {
  if (!pendingAssetCleanup) return "none";
  if (!life || status !== "queued" || youtubeVideoId) return "orphan";
  return rewriteProgress ?? "running";
}

function pendingCleanupTools(video: VideoToolInput): VideoToolId[] {
  const view = pendingCleanupView(video);
  if (view === "finished") return ["lifecleanup"];
  return view === "stalled" ? ["liferewrite"] : [];
}

/** Công cụ hợp lệ với trạng thái hiện tại của video, theo thứ tự hiện nút. Video còn ảnh cũ chưa dọn chỉ còn "dọn ảnh cũ"; video bị khoá hàng chỉ còn "bỏ khoá". */
export function availableVideoTools(video: VideoToolInput): VideoToolId[] {
  if (video.pendingAssetCleanup) return pendingCleanupTools(video);
  if (video.slimRewriting) return ["unlock"];
  const tools: [VideoToolId, boolean][] = [
    ["requc", canRerunQc(video)],
    ["rerender", canRerender(video)],
    ["lifethumbs", canRedoLifeAssets(video)],
    ["retitle", canRedoLifeAssets(video)],
    ["doctorscore", canRedoLifeAssets(video)],
    ["liferewrite", canRewriteLifeStory(video)],
  ];
  return tools.filter(([, allowed]) => allowed).map(([tool]) => tool);
}

/** Công cụ chạy AI (bị chặn khi studio tạm dừng AI); bỏ khoá và dọn ảnh cũ chỉ sửa DB/xoá file. */
export function toolNeedsAi(tool: VideoToolId): boolean {
  return tool !== "unlock" && tool !== "lifecleanup";
}

/** Lệnh `render.yml` (JOB_ARG) của công cụ; "bỏ khoá" chỉ sửa DB và "dựng lại" đi qua `rerenderAction` nên không có lệnh. */
export function videoToolCommand(tool: VideoToolId, videoId: number, chapterId: number): string | null {
  if (tool === "unlock" || tool === "rerender") return null;
  return COMMAND_BUILDERS[tool]({ videoId, chapterId });
}

/** Link danh sách lượt chạy GitHub Actions để chủ kênh theo dõi lệnh vừa gửi; repo thiếu/sai định dạng thì không có link. */
export function actionsRunsUrl(repo: string | undefined): string | null {
  if (!repo || !REPO_PATTERN.test(repo)) return null;
  return `https://github.com/${repo}/actions`;
}

export type ScoreVerdict = "ok" | "bad" | "none";

/** Điểm so với ngưỡng đạt: "none" khi chưa có điểm hoặc kênh không có ngưỡng (không in "chưa đạt" oan). */
export function scoreVerdict(value: number | null, passScore: number | null): ScoreVerdict {
  if (value === null || passScore === null) return "none";
  return value >= passScore ? "ok" : "bad";
}

/** Nhãn đạt/chưa đạt theo ngưỡng; null khi chưa có điểm hoặc kênh không có ngưỡng. */
export function passVerdictView(value: number | null, passScore: number | null): StatusView | null {
  const verdict = scoreVerdict(value, passScore);
  if (verdict === "none") return null;
  return verdict === "ok" ? { tone: "ok", label: "Đạt" } : { tone: "bad", label: "Chưa đạt" };
}
