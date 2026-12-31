import type { Video } from "@/db/schema";
import { isDetectiveStory } from "@/lib/detective/detective-story";
import { hasOwnRenderer, isFootballStory, ownRendererMessage } from "@/lib/football/football-story";

export { assertCommonWriting } from "@/lib/football/football-story";
import type { StatusView } from "@/lib/settings-status";

export type VideoToolId = "requc" | "rerender" | "lifethumbs" | "retitle" | "doctorscore";

/** Phần của một video mà quyết định hiện nút công cụ cần xét. */
export type VideoToolInput = {
  status: Video["status"];
  uploadStatus: Video["uploadStatus"];
  youtubeVideoId: string | null;
  /** `meta.slimRewriting`: truyện đang được viết lại, render hoãn nhận video — web chỉ hiển thị, không có công cụ nào cho video này. */
  slimRewriting: boolean;
  /** Truyện thuộc kênh chuyện đời (chỉ kênh này có lệnh làm lại thumbnail/tiêu đề). */
  life: boolean;
  /** Có bản dài để chấm QC. */
  hasExport: boolean;
  /** Thể loại bộ truyện; thiếu thì không suy ra kênh bóng đá từ thể loại. */
  genre?: string | null;
  /** Khoá kênh của bộ truyện. */
  channel?: string | null;
};

const QC_RERUN_STATUSES: readonly Video["status"][] = ["awaiting_approval", "held"];
const RERENDER_STATUSES: readonly Video["status"][] = ["queued", "ready", "failed", "held", "awaiting_approval"];
const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;

const COMMAND_BUILDERS: Record<Exclude<VideoToolId, "rerender">, (ids: { videoId: number; chapterId: number }) => string> = {
  requc: ({ videoId }) => `requc:${videoId}`,
  lifethumbs: ({ videoId }) => `lifethumbs:${videoId}`,
  retitle: ({ videoId }) => `retitle:${videoId}`,
  doctorscore: ({ chapterId }) => `doctorscore:${chapterId}`,
};

/**
 * @param video - Render state and available export.
 * @returns Whether the long video is available for review.
 */
function canRerunQc({ status, youtubeVideoId, hasExport, genre, channel }: VideoToolInput): boolean {
  if (isDetectiveStory({ genre, channel })) {
    return false;
  }

  return hasExport && !youtubeVideoId && QC_RERUN_STATUSES.includes(status);
}

function canRerender({ status, uploadStatus, youtubeVideoId, genre, channel }: VideoToolInput): boolean {
  if (hasOwnRenderer({ genre, channel })) {
    return false;
  }

  return !youtubeVideoId && uploadStatus !== "uploading" && RERENDER_STATUSES.includes(status);
}

function canRedoLifeAssets({ status, life }: VideoToolInput): boolean {
  return life && status !== "rendering";
}

/** Lý do không dựng lại được video đang bị khoá viết lại (`meta.slimRewriting`); dùng cho cả nút và server action. */
export const REWRITE_HOLD_MESSAGE = "Video đang chờ viết lại — chưa dựng lại được. Chờ truyện viết xong.";

const APPROVAL_GATE_MESSAGES: Record<string, string> = {
  blocked: "Đã duyệt tay — bỏ qua cổng mở đầu/kịch bản trượt luật, đang render video.",
  pending: "Đã duyệt — NHƯNG mở đầu/kịch bản CHƯA được chấm (viết trên web, bỏ qua vì giới hạn 300s). Đang render video — chủ kênh nên tự nghe lại mở đầu.",
};

const PUBLISHED_STATUS = "published" satisfies Video["status"];

const UPLOADING_STATUS = "uploading" satisfies Video["uploadStatus"];

/** Trạng thái video server cần xét trước khi nhận lệnh dựng lại. */
export type RerenderCandidate = Pick<VideoToolInput, "status" | "uploadStatus" | "slimRewriting" | "genre" | "channel">;

/**
 * Lý do server từ chối dựng lại một video; nhận thì null.
 * @param video - trạng thái video cùng thể loại và kênh của bộ
 * @returns câu báo cho chủ kênh hoặc null
 */
export function rerenderBlockedReason({ status, uploadStatus, slimRewriting, genre, channel }: RerenderCandidate): string | null {
  const ownRenderer = ownRendererMessage({ genre, channel });
  const rules: [boolean, string][] = [
    [slimRewriting, REWRITE_HOLD_MESSAGE],
    [ownRenderer !== null, ownRenderer ?? ""],
    [status === PUBLISHED_STATUS, "Video đã đăng — không render lại."],
    [uploadStatus === UPLOADING_STATUS, "Đang upload YouTube — chờ xong rồi hãy render lại."],
  ];
  const blocked = rules.find(([applies]) => applies);
  const reason = blocked?.[1] ?? null;

  return reason;
}

const QUICK_RERENDER_STATUSES: readonly Video["status"][] = ["failed", "ready", "queued"];

/** Nút "Render lại" ở thanh trên màn flow: video lỗi/sẵn sàng/chờ dựng, hoặc đang dựng nhưng treo; video đang khoá viết lại thì chỉ đọc. */
export function canQuickRerender({ status, slimRewriting, genre, channel }: Pick<VideoToolInput, "status" | "slimRewriting" | "genre" | "channel">, stale: boolean): boolean {
  if (slimRewriting || hasOwnRenderer({ genre, channel })) return false;
  return QUICK_RERENDER_STATUSES.includes(status) || stale;
}

/** Dữ kiện chọn câu báo sau khi duyệt hoặc bỏ duyệt chương. */
export type ApprovalNotice = Pick<VideoToolInput, "genre" | "channel"> & {
  /** True khi vừa duyệt, false khi vừa bỏ duyệt. */
  approved: boolean;
  /** Cổng mở đầu/kịch bản của chương. */
  openingGate?: { status: string } | null;
};

/**
 * Câu báo sau khi duyệt. Cổng mở đầu/kịch bản không chặn duyệt tay nên phải nói rõ khi chủ kênh bỏ qua nó.
 * @param notice - kết quả duyệt, cổng mở đầu và bộ của chương
 * @returns câu hiện cho chủ kênh
 */
export function chapterApprovalMessage({ approved, openingGate, genre, channel }: ApprovalNotice): string {
  if (!approved) {
    return "Đã bỏ duyệt.";
  }

  if (isFootballStory({ genre, channel })) {
    return "Đã duyệt — kênh bóng đá chưa có đường dựng, video đang chờ.";
  }

  if (isDetectiveStory({ genre, channel })) {
    return "Đã duyệt — máy dựng video trinh thám, xong thì chờ bạn duyệt ở trang Video; video đang dựng hoặc đã dựng xong thì giữ nguyên.";
  }

  const openingStatus = openingGate?.status ?? "";
  const skippedGate = APPROVAL_GATE_MESSAGES[openingStatus];

  return skippedGate ?? "Đã duyệt — đang render video.";
}

/** Công cụ hợp lệ với trạng thái hiện tại của video, theo thứ tự hiện nút. Video đang bị khoá viết lại (`slimRewriting`) không có công cụ nào. */
export function availableVideoTools(video: VideoToolInput): VideoToolId[] {
  if (video.slimRewriting) return [];
  const tools: [VideoToolId, boolean][] = [
    ["requc", canRerunQc(video)],
    ["rerender", canRerender(video)],
    ["lifethumbs", canRedoLifeAssets(video)],
    ["retitle", canRedoLifeAssets(video)],
    ["doctorscore", canRedoLifeAssets(video)],
  ];
  return tools.filter(([, allowed]) => allowed).map(([tool]) => tool);
}

/** Lệnh `render.yml` (JOB_ARG) của công cụ; "dựng lại" đi qua `rerenderAction` nên không có lệnh. */
export function videoToolCommand(tool: VideoToolId, videoId: number, chapterId: number): string | null {
  if (tool === "rerender") return null;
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
