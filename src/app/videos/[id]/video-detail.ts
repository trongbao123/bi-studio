import { clockVn, vnDayIndex } from "@/lib/home-schedule";
import { QC_CRITERIA, REQUIRED_EDITORIAL_SCORES, type QcCriterion, type QcIssue } from "@/lib/crew/qc-types";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { WEB_ARTIST_PENDING_MESSAGE } from "@/lib/web-artist/constants/web-artist.constant";
import { STAGE_LABELS, STORY_STAGES, videoHref, type StoryAction, type StoryFlow } from "@/lib/story-flow/flow";
import type { Video } from "@/db/schema";
import { formatQcTime, REVIEW_STATUSES } from "@/lib/video-review";
import { DECIMAL_COMMA, MAX_NAMED_MOMENTS, MAX_QC_MARKERS, QC_CRITERION_LABELS, TWO_DIGITS, VIEW_LOCALE, VIEW_TIME_ZONE } from "./constants/video-detail.constant";
import { EXPIRED_BOX_BODY } from "@/lib/football/constants/review.constant";
import type { FootballReview } from "@/lib/football/edition-review";
import { OwnerActionKind } from "./enums/OwnerActionKind.enum";
import { WEB_TEXT_FALLBACK_LABEL, WEB_TEXT_HEADING } from "@/lib/web-text/constants/web-text.constant";
import { OwnerTone } from "./enums/OwnerTone.enum";
import { QcVerdict } from "./enums/QcVerdict.enum";
import { StepStatus } from "./enums/StepStatus.enum";

/** Số chữ số thập phân khi hiện điểm. */
const SCORE_DECIMALS = 1;

/** Hệ số làm tròn điểm tới 1 chữ số thập phân. */
const SCORE_SCALE = 10;

/** Phần trăm tối đa của thanh phát. */
const FULL_PERCENT = 100;

/** Tab Nâng cao của trang video. */
const ADVANCED_TAB = "?tab=advanced";

/** Tiêu chí có ngưỡng riêng: QC buộc từng cửa sổ phải đạt điểm đạt (`REQUIRED_EDITORIAL_SCORES`). */
const RATED_CRITERIA: readonly QcCriterion[] = REQUIRED_EDITORIAL_SCORES;

/** Chữ cuối nhãn bước đang dừng theo tình trạng. */
const STATE_SUFFIX: Record<StageState, string> = {
  [StageState.Todo]: "chưa làm",
  [StageState.Waiting]: "đến lượt bạn",
  [StageState.Running]: "máy đang làm",
  [StageState.Blocked]: "bị dừng",
  [StageState.Done]: "đã xong",
};

/** Nhãn nhỏ trên hộp Việc của bạn theo tình trạng. */
const STATE_BADGE: Record<StageState, string> = {
  [StageState.Todo]: "Đến lượt bạn",
  [StageState.Waiting]: "Đến lượt bạn",
  [StageState.Running]: "Máy đang làm",
  [StageState.Blocked]: "Bị dừng",
  [StageState.Done]: "Đã đăng",
};

/** Màu hộp theo tình trạng. */
const STATE_TONE: Record<StageState, OwnerTone> = {
  [StageState.Todo]: OwnerTone.Waiting,
  [StageState.Waiting]: OwnerTone.Waiting,
  [StageState.Running]: OwnerTone.Machine,
  [StageState.Blocked]: OwnerTone.Blocked,
  [StageState.Done]: OwnerTone.Done,
};

/** Tiêu đề hộp theo tình trạng (trường hợp lỗi đăng nhập có tiêu đề riêng). */
const STATE_HEADING: Record<StageState, string> = {
  [StageState.Todo]: "Việc của bạn",
  [StageState.Waiting]: "Xem xong thì quyết định",
  [StageState.Running]: "Máy đang làm",
  [StageState.Blocked]: "Video đang bị dừng",
  [StageState.Done]: "Đã đăng lên YouTube",
};

/** Tiêu đề hộp khi chủ kênh phải làm ở chương chứ chưa có video để xem. */
const CHAPTER_STEP_HEADING: Partial<Record<StoryStage, string>> = {
  [StoryStage.ReviewStory]: "Đọc truyện rồi duyệt",
  [StoryStage.Render]: "Sửa chương rồi dựng lại",
};

/** Lý do nút dựng lại bị khoá khi chờ đăng nhập lại. */
const RERENDER_LOCKED_BY_LOGIN = "Đăng nhập lại trước, rồi máy mới dựng tiếp được.";

/** Lý do nút dựng lại bị khoá khi trạng thái video không cho dựng. */
const RERENDER_LOCKED_BY_STATE = "Video đang ở trạng thái không dựng lại được.";

/** Chữ nút sửa chương rồi dựng lại. */
const EDIT_CHAPTER_LABEL = "Sửa chương và dựng lại";

/** Câu thay lý do chung khi chưa có bản dựng nào để xem. */
const NO_EXPORT_BODY = "Chưa có bản dựng để xem.";

/** Lý do nút duyệt bị khoá khi chưa có bản dựng. */
const APPROVE_LOCKED_NO_EXPORT = "Chưa có bản dựng để duyệt.";

/** Lý do nút duyệt bị khoá khi video không còn ở trạng thái duyệt được. */
const APPROVE_LOCKED_BY_STATE = "Video không ở trạng thái duyệt được.";

/** Một dòng tiêu chí trong thẻ "Máy QC nhận xét". */
export interface QcRow {
  /** Tiêu chí. */
  criterion: QcCriterion;
  /** Tên bằng lời thường. */
  label: string;
  /** Điểm đã làm tròn, dấu phẩy. */
  scoreText: string;
  /** Điểm số thực, để vẽ thanh. */
  score: number;
  /** Chữ ngưỡng ("cần 95"), null khi tiêu chí chưa có ngưỡng riêng. */
  thresholdText: string | null;
  /** Ngưỡng số, null khi chưa có. */
  threshold: number | null;
  /** Đạt hay chưa. */
  verdict: QcVerdict;
  /** Một câu giải thích; rỗng khi đạt hoặc chưa có ngưỡng. */
  why: string;
}

/** Đầu vào chuyển điểm QC thành lời. */
export interface QcRowsInput {
  /** Điểm từng tiêu chí đã lưu (`videos.qc.byCriterion`), null khi video chưa chấm QC. */
  byCriterion: Record<QcCriterion, number | null> | null;
  /** Điểm đạt hiện hành của QC. */
  passScore: number;
  /** Lỗi QC đã định vị theo giây của bản xuất. */
  issues: QcIssue[];
}

/** Một vạch đỏ trên thanh phát. */
export interface QcMarker {
  /** Giây trên bản xuất. */
  at: number;
  /** Vị trí 0–100 trên thanh. */
  percent: number;
  /** Giờ phút giây để đọc. */
  time: string;
  /** Ghi chú của máy QC. */
  note: string;
}

/** Lỗi QC và thời lượng bản xuất để đặt vạch đỏ. */
export interface QcMarkerSource {
  /** Lỗi QC đã định vị theo giây của bản xuất. */
  issues: QcIssue[];
  /** Thời lượng bản xuất (giây), null khi chưa biết. */
  durationSec: number | null;
}

/** Một ô trên dải 6 bước. */
export interface StageStep {
  /** Bước. */
  stage: StoryStage;
  /** Đã xong, đang dừng hay chưa tới. */
  status: StepStatus;
  /** Chữ trên ô. */
  label: string;
}

/** Một nút trong hộp Việc của bạn. */
export interface OwnerButton {
  /** Loại nút. */
  kind: OwnerActionKind;
  /** Chữ trên nút. */
  label: string;
  /** Đích khi là nút mở trang, null với nút chạy việc. */
  href: string | null;
  /** Lý do nút đang khoá; null khi bấm được. */
  lockedReason: string | null;
}

/** Nội dung hộp Việc của bạn. */
export interface OwnerBox {
  /** Màu hộp. */
  tone: OwnerTone;
  /** Nhãn nhỏ trên cùng. */
  badge: string;
  /** Tiêu đề hộp. */
  heading: string;
  /** Một đoạn lời thường. */
  body: string;
  /** Nút chính, null khi máy đang làm. */
  primary: OwnerButton | null;
  /** Nút phụ, null khi không có. */
  secondary: OwnerButton | null;
  /** Hiện lối "Trả về kèm ghi chú". */
  canReturn: boolean;
  /** Lỗi metadata còn lại; có thì hỏi lại trước khi duyệt/đăng. */
  metadataIssues?: readonly string[] | null;
  /** Bản tin bóng đá: lối trả về là bỏ hẳn bản này. */
  discards?: boolean;
}

/** Đầu vào dựng hộp Việc của bạn. */
export interface OwnerBoxInput {
  /** Vòng đời chương và việc tiếp theo. */
  flow: StoryFlow;
  /** Giai đoạn của video. */
  phase: VideoPhase;
  /** Video. */
  videoId: number;
  /** Chương. */
  chapterId: number;
  /** Đã có bản xuất long.mp4. */
  hasExport: boolean;
  /** Chủ kênh duyệt đăng được lúc này. */
  canApprove: boolean;
  /** Dựng lại được lúc này. */
  canRerender: boolean;
  /** Đăng lại YouTube được lúc này. */
  canRepublish: boolean;
  /** Dựng dừng vì AI hết phiên đăng nhập. */
  isLoginExpired: boolean;
  /** Các dòng QC đã diễn giải, để nêu tiêu chí chưa đạt. */
  qcRows: QcRow[];
  /** Trang sửa chương khi chương bị giữ vì lỗi nội dung (phải sửa rồi mới dựng lại), null khi không cần. */
  editChapterHref: string | null;
  /** Bây giờ. */
  now: Date;
  /** Bản tin bóng đá, null hoặc vắng với kênh khác. */
  football?: Pick<FootballReview, "expired"> | null;
}

/**
 * Tên các bản nhạc được ghi công trong `videos.meta.musicSources`.
 *
 * @param sources - Giá trị thô của `musicSources`; meta có thể thiếu hoặc sai kiểu.
 * @returns Tên asset theo thứ tự ghi công, bỏ trùng và mục không đọc được; rỗng khi chưa ghi công.
 */
export function musicAssetNames(sources: unknown): string[] {
  if (!Array.isArray(sources)) return [];

  const entries: unknown[] = sources;
  const names = entries.map(readMusicAsset).filter((name): name is string => name !== null);

  return [...new Set(names)];
}

/**
 * Đọc tên asset của một mục `musicSources`.
 *
 * @param entry - Mục thô, có thể không phải object.
 * @returns Tên asset khi là chuỗi, không thì null.
 */
function readMusicAsset(entry: unknown): string | null {
  if (typeof entry !== "object" || entry === null) return null;

  const { asset } = entry as { asset?: unknown };

  return typeof asset === "string" ? asset : null;
}

/**
 * Điểm làm tròn 1 chữ số, dấu phẩy tiếng Việt.
 * @param score - điểm
 * @returns chữ hiển thị
 */
export function formatScore(score: number): string {
  return score.toFixed(SCORE_DECIMALS).replace(".", DECIMAL_COMMA);
}

/**
 * Điểm ngưỡng, bỏ phần lẻ khi là số nguyên.
 * @param threshold - ngưỡng
 * @returns chữ hiển thị
 */
function formatThreshold(threshold: number): string {
  const rounded = Math.round(threshold * SCORE_SCALE) / SCORE_SCALE;

  return String(rounded).replace(".", DECIMAL_COMMA);
}

/**
 * Giờ hẹn đăng để ghi trên nút: cùng ngày chỉ giờ, khác ngày thêm ngày/tháng.
 * @param publishAt - giờ hẹn
 * @param now - bây giờ
 * @returns "19:00" hoặc "19:00 20/12"
 */
export function formatPublishSlot(publishAt: Date, now: Date): string {
  const time = clockVn(publishAt);
  if (vnDayIndex(publishAt) === vnDayIndex(now)) {
    return time;
  }

  const date = publishAt.toLocaleDateString(VIEW_LOCALE, { timeZone: VIEW_TIME_ZONE, day: TWO_DIGITS, month: TWO_DIGITS });

  return `${time} ${date}`;
}

/**
 * Câu giải thích tiêu chí chưa đạt: thiếu bao nhiêu điểm và các mốc máy QC chê.
 * @param gap - số điểm còn thiếu
 * @param moments - các mốc lỗi (giây), đã sắp theo thời gian
 * @returns câu giải thích
 */
function explainShortfall(gap: number, moments: number[]): string {
  const shortfall = `Thiếu ${formatScore(gap)} điểm.`;
  if (moments.length === 0) {
    return shortfall;
  }

  const named = moments.slice(0, MAX_NAMED_MOMENTS).map(formatQcTime).join(", ");

  return `${shortfall} Máy QC chê các đoạn lúc ${named}.`;
}

/**
 * Các mốc lỗi (giây) của một tiêu chí, tăng dần, không trùng.
 * @param issues - lỗi QC
 * @param criterion - tiêu chí
 * @returns mốc giây
 */
function momentsOf(issues: QcIssue[], criterion: QcCriterion): number[] {
  const own = issues.filter((issue) => issue.criterion === criterion);
  const moments = own.map((issue) => issue.at);

  const unique = [...new Set(moments)];

  return unique.sort((a, b) => a - b);
}

/**
 * Dòng QC của một tiêu chí có điểm.
 * @param criterion - tiêu chí
 * @param score - điểm
 * @param qcData - điểm đạt và lỗi QC
 * @returns dòng QC
 */
function rowOf(criterion: QcCriterion, score: number, qcData: QcRowsInput): QcRow {
  const label = QC_CRITERION_LABELS[criterion];
  const scoreText = formatScore(score);
  const isRated = RATED_CRITERIA.includes(criterion);
  if (!isRated) {
    return { criterion, label, scoreText, score, thresholdText: null, threshold: null, verdict: QcVerdict.Unrated, why: "" };
  }

  const threshold = qcData.passScore;
  const thresholdText = `cần ${formatThreshold(threshold)}`;
  const isPass = score >= threshold;
  const rawGap = threshold - score;
  const gap = Math.round(rawGap * SCORE_SCALE) / SCORE_SCALE;
  const moments = momentsOf(qcData.issues, criterion);
  const why = isPass ? "" : explainShortfall(gap, moments);
  const verdict = isPass ? QcVerdict.Pass : QcVerdict.Fail;

  return { criterion, label, scoreText, score, thresholdText, threshold, verdict, why };
}

/**
 * Chuyển điểm QC đã lưu thành các dòng đọc được. Tiêu chí không áp dụng (điểm null) bị bỏ; tiêu chí QC không đặt
 * ngưỡng riêng chỉ hiện điểm, không gán Đạt/Chưa đạt.
 * @param qcData - điểm từng tiêu chí, điểm đạt, lỗi
 * @returns các dòng QC theo thứ tự tiêu chí
 */
export function describeQcRows(qcData: QcRowsInput): QcRow[] {
  const scores = qcData.byCriterion;
  if (!scores) {
    return [];
  }

  const scored = QC_CRITERIA.filter((criterion) => scores[criterion] !== null);

  return scored.map((criterion) => rowOf(criterion, scores[criterion] as number, qcData));
}

/**
 * Vạch đỏ của một lỗi QC.
 * @param issue - lỗi
 * @param durationSec - thời lượng bản xuất (giây)
 * @returns vạch
 */
function markerOf(issue: QcIssue, durationSec: number): QcMarker {
  const percent = (issue.at / durationSec) * FULL_PERCENT;
  const time = formatQcTime(issue.at);

  return { at: issue.at, percent, time, note: issue.note };
}

/**
 * Vạch đỏ trên thanh phát: mỗi mốc lỗi một vạch, bỏ mốc trùng hoặc vượt thời lượng.
 * @param source - lỗi QC và thời lượng bản xuất
 * @returns các vạch theo thứ tự thời gian
 */
export function qcMarkers(source: QcMarkerSource): QcMarker[] {
  const { issues, durationSec } = source;
  if (!durationSec || durationSec <= 0) {
    return [];
  }

  const inside = issues.filter((issue) => issue.at >= 0 && issue.at < durationSec);
  const ordered = [...inside].sort((a, b) => a.at - b.at);
  const unique = ordered.filter((issue, index) => index === 0 || issue.at !== ordered[index - 1].at);

  const shown = unique.slice(0, MAX_QC_MARKERS);

  return shown.map((issue) => markerOf(issue, durationSec));
}

/**
 * Trạng thái một bước so với bước đang dừng.
 * @param flow - vòng đời
 * @param stage - bước
 * @returns đã xong, đang dừng hay chưa tới
 */
function statusOfStage(flow: StoryFlow, stage: StoryStage): StepStatus {
  if (flow.doneStages.includes(stage)) {
    return StepStatus.Done;
  }

  return stage === flow.stage ? StepStatus.Current : StepStatus.Upcoming;
}

/**
 * Một ô của dải bước: bước xong chỉ có tên, bước dừng kèm số thứ tự và tình trạng.
 * @param flow - vòng đời
 * @param stage - bước
 * @param index - vị trí (từ 0) trong 6 bước
 * @returns ô
 */
function stepOf(flow: StoryFlow, stage: StoryStage, index: number): StageStep {
  const status = statusOfStage(flow, stage);
  const name = STAGE_LABELS[stage];
  const numbered = `${index + 1}. ${name}`;
  const current = `${numbered} — ${STATE_SUFFIX[flow.state]}`;
  const labelByStatus: Record<StepStatus, string> = { [StepStatus.Done]: name, [StepStatus.Current]: current, [StepStatus.Upcoming]: numbered };

  return { stage, status, label: labelByStatus[status] };
}

/**
 * Dải 6 bước: bước xong dấu tích, bước dừng nổi bật kèm lý do ngắn.
 * @param flow - vòng đời của chương
 * @returns 6 ô theo thứ tự
 */
export function describeStageStrip(flow: StoryFlow): StageStep[] {
  return STORY_STAGES.map((stage, index) => stepOf(flow, stage, index));
}

/**
 * Chữ nút duyệt: giờ hẹn còn ở phía trước thì ghi giờ, đã qua thì đăng ngay.
 * @param publishAt - giờ hẹn, null khi chưa hẹn
 * @param now - bây giờ
 * @returns chữ nút
 */
function approveLabel(publishAt: Date | null, now: Date): string {
  if (!publishAt) {
    return "Duyệt và đăng";
  }

  if (publishAt.getTime() <= now.getTime()) {
    return "Duyệt và đăng ngay";
  }

  const slot = formatPublishSlot(publishAt, now);

  return `Duyệt và đăng lúc ${slot}`;
}

/**
 * Nút chính của trường hợp video chờ duyệt.
 * @param facts - đầu vào hộp
 * @returns nút duyệt, khoá kèm lý do khi chưa duyệt được
 */
function approveButton(facts: OwnerBoxInput): OwnerButton {
  const publishAt = facts.flow.publishAt;
  const label = approveLabel(publishAt, facts.now);
  const lockedReason = approveLockReason(facts);

  return { kind: OwnerActionKind.Approve, label, href: null, lockedReason };
}

/**
 * Vì sao chưa duyệt được; null khi duyệt được.
 * @param facts - đầu vào hộp
 * @returns lý do hoặc null
 */
function approveLockReason(facts: OwnerBoxInput): string | null {
  if (facts.canApprove) {
    return null;
  }

  return facts.hasExport ? APPROVE_LOCKED_BY_STATE : APPROVE_LOCKED_NO_EXPORT;
}

/**
 * Nút dựng lại.
 * @param canRerender - dựng lại được
 * @param lockedReason - lý do khoá khi không được
 * @returns nút
 */
function rerenderButton(canRerender: boolean, lockedReason: string): OwnerButton {
  const reason = canRerender ? null : lockedReason;

  return { kind: OwnerActionKind.Rerender, label: "Dựng lại video", href: null, lockedReason: reason };
}

/**
 * Nút mở trang từ việc tiếp theo của luồng; nút "Xem lỗi" trỏ về chính trang này thì mở tab Nâng cao.
 * @param action - việc tiếp theo
 * @param videoId - video
 * @returns nút
 */
function linkButton(action: StoryAction, videoId: number): OwnerButton {
  const isSelfLink = action.href === videoHref(videoId);
  const href = isSelfLink ? `${action.href}${ADVANCED_TAB}` : action.href;

  return { kind: OwnerActionKind.Link, label: action.label, href, lockedReason: null };
}

/**
 * Tiêu đề hộp lỗi đăng nhập: "Đăng nhập lại Codex" thành "Cần đăng nhập lại Codex".
 * @param label - chữ nút đăng nhập
 * @returns tiêu đề
 */
function loginHeading(label: string): string {
  const lowered = label.charAt(0).toLowerCase() + label.slice(1);

  return `Cần ${lowered}`;
}

/**
 * Lời giải thích video chờ duyệt: nêu tiêu chí QC chưa đạt (nếu có) cùng điểm.
 * @param reason - lý do chung của luồng
 * @param qcRows - các dòng QC
 * @returns đoạn lời thường
 */
function reviewBody(reason: string, qcRows: QcRow[]): string {
  const failing = qcRows.filter((row) => row.verdict === QcVerdict.Fail);
  if (failing.length === 0) {
    return reason;
  }

  const names = failing.map((row) => `${row.label.toLowerCase()} (${row.scoreText}, ${row.thresholdText})`).join("; ");

  return `${reason} Chưa đạt: ${names}.`;
}

/**
 * Hai nút của video bị dừng: nút chính theo việc tiếp theo, nút phụ dựng lại (khoá khi chờ đăng nhập).
 * @param facts - đầu vào hộp
 * @returns nút chính và nút phụ
 */
function blockedButtons(facts: OwnerBoxInput): Pick<OwnerBox, "primary" | "secondary"> {
  const primary = facts.flow.action ? linkButton(facts.flow.action, facts.videoId) : null;
  if (facts.canRepublish) {
    const republish = { kind: OwnerActionKind.Republish, label: "Đăng lại lên YouTube", href: null, lockedReason: null };

    return { primary, secondary: republish };
  }

  const lockedReason = facts.isLoginExpired ? RERENDER_LOCKED_BY_LOGIN : RERENDER_LOCKED_BY_STATE;
  const canRerender = facts.canRerender && !facts.isLoginExpired;

  return { primary, secondary: rerenderButton(canRerender, lockedReason) };
}

/**
 * Nút phụ của video chờ duyệt: chương bị giữ vì nội dung thì sửa chương, còn lại dựng lại.
 * @param facts - đầu vào hộp
 * @returns nút phụ
 */
function reviewSecondary(facts: OwnerBoxInput): OwnerButton {
  if (facts.editChapterHref && !facts.canRerender) {
    return { kind: OwnerActionKind.Link, label: EDIT_CHAPTER_LABEL, href: facts.editChapterHref, lockedReason: null };
  }

  return rerenderButton(facts.canRerender, RERENDER_LOCKED_BY_STATE);
}

/**
 * Nút của hộp theo giai đoạn video.
 * @param facts - đầu vào hộp
 * @returns nút chính và nút phụ
 */
function buttonsOf(facts: OwnerBoxInput): Pick<OwnerBox, "primary" | "secondary"> {
  const { phase, flow } = facts;
  if (phase === VideoPhase.Published) {
    const primary = flow.action ? linkButton(flow.action, facts.videoId) : null;

    return { primary, secondary: null };
  }

  if (flow.state === StageState.Blocked) {
    return blockedButtons(facts);
  }

  if (flow.waitingForWebText) {
    const primary = { kind: OwnerActionKind.CliText, label: WEB_TEXT_FALLBACK_LABEL, href: null, lockedReason: null };

    return { primary, secondary: null };
  }

  const isOwnerStepBeforeReview = flow.stage !== StoryStage.ReviewVideo && Boolean(flow.action);
  if (isOwnerStepBeforeReview && flow.action) {
    const canOfferRerender = flow.stage === StoryStage.Render && !facts.editChapterHref;
    const secondary = canOfferRerender ? rerenderButton(facts.canRerender, RERENDER_LOCKED_BY_STATE) : null;
    const primary = flow.waitingForWebArt ? null : linkButton(flow.action, facts.videoId);

    return { primary, secondary };
  }

  if (phase === VideoPhase.Review) {
    return { primary: approveButton(facts), secondary: reviewSecondary(facts) };
  }

  return { primary: null, secondary: null };
}

/**
 * Đoạn lời thường của hộp: video chờ duyệt nêu tiêu chí chưa đạt, video đã đăng nêu giờ đăng.
 * @param facts - đầu vào hộp
 * @param isReview - đang chờ chủ kênh duyệt
 * @returns đoạn lời
 */
function bodyOf(facts: OwnerBoxInput, isReview: boolean): string {
  const { flow, phase, now } = facts;

  if (isReview && !facts.hasExport) {
    return facts.editChapterHref ? `${NO_EXPORT_BODY} Sửa chương rồi dựng lại.` : NO_EXPORT_BODY;
  }

  if (isReview) {
    return reviewBody(flow.reason, facts.qcRows);
  }

  if (phase === VideoPhase.Published && flow.publishAt) {
    const slot = formatPublishSlot(flow.publishAt, now);

    return `Đăng lúc ${slot}.`;
  }

  return flow.reason;
}

/**
 * Tiêu đề hộp: lỗi đăng nhập nêu việc đăng nhập; video chờ extension vẽ ảnh nêu chờ vẽ; việc chờ chủ kênh ở chương nêu đúng việc đó; còn lại theo trạng thái.
 * @param facts - đầu vào hộp
 * @returns tiêu đề
 */
function headingOf(facts: OwnerBoxInput): string {
  const { flow } = facts;
  if (facts.isLoginExpired && flow.action) {
    return loginHeading(flow.action.label);
  }

  if (flow.waitingForWebArt) {
    return WEB_ARTIST_PENDING_MESSAGE;
  }

  if (flow.waitingForWebText) {
    return WEB_TEXT_HEADING;
  }

  const chapterStepHeading = CHAPTER_STEP_HEADING[flow.stage];
  if (flow.state === StageState.Waiting && chapterStepHeading) {
    return chapterStepHeading;
  }

  return STATE_HEADING[flow.state];
}

const HELD_EDIT_HREF_MARK = "#edit-held";

function acceptedFootballButton({ button, expired }: { button: OwnerButton | null; expired: boolean }): OwnerButton | null {
  if (!button) {
    return null;
  }

  const rebuilds = button.kind === OwnerActionKind.Rerender || Boolean(button.href?.includes(HELD_EDIT_HREF_MARK));
  const lateApproval = expired && button.kind === OwnerActionKind.Approve;
  const refused = rebuilds || lateApproval;

  return refused ? null : button;
}

function asFootballBox({ box, facts }: { box: OwnerBox; facts: OwnerBoxInput }): OwnerBox {
  const { football, phase, flow, hasExport } = facts;
  if (!football) {
    return box;
  }

  const { expired } = football;
  const awaitsOwner = phase === VideoPhase.Review && flow.stage === StoryStage.ReviewVideo && flow.state !== StageState.Blocked;
  const lateReview = awaitsOwner && expired;
  const lateDiscard = lateReview && hasExport;
  const primary = acceptedFootballButton({ button: box.primary, expired });
  const secondary = acceptedFootballButton({ button: box.secondary, expired });
  const body = lateReview ? EXPIRED_BOX_BODY : box.body;
  const canReturn = box.canReturn || lateDiscard;

  return { ...box, primary, secondary, body, canReturn, discards: true };
}

/**
 * Dựng hộp "Việc của bạn": một nút chính, một nút phụ, nút nào khoá đều có lý do.
 * @param facts - luồng, giai đoạn video và những việc đang làm được
 * @returns nội dung hộp
 */
export function describeOwnerBox(facts: OwnerBoxInput): OwnerBox {
  const { flow, phase } = facts;
  const { primary, secondary } = buttonsOf(facts);
  const isReview = phase === VideoPhase.Review && flow.stage === StoryStage.ReviewVideo && flow.state !== StageState.Blocked;
  const body = bodyOf(facts, isReview);
  const heading = headingOf(facts);

  const shared = { tone: STATE_TONE[flow.state], badge: STATE_BADGE[flow.state], heading, body, primary, secondary, canReturn: isReview && facts.canApprove };
  const box = asFootballBox({ box: shared, facts });

  return box;
}

/** Đầu vào chọn các khối phụ của mặt duyệt. */
export interface ReviewExtrasInput {
  /** Trạng thái video. */
  status: Video["status"];
  /** Video là bản gộp nhiều chương. */
  isCompilation: boolean;
  /** Truyện đang được viết lại nên video bị khoá. */
  slimRewriting: boolean;
  /** Nhận xét biên tập về phần mở đầu, null khi không có. */
  elderOpeningWarning: string | null;
  /** Chương bị giữ vì nội dung và sửa được. */
  editableChapter: boolean;
  /** Các lỗi kịch bản khiến chương bị giữ. */
  scriptIssues: string[];
  /** Duyệt đăng được lúc này. */
  canApprove: boolean;
  /** Công cụ hợp lệ với video. */
  tools: readonly string[];
}

/** Các khối phụ nào hiện ở mặt duyệt. */
export interface ReviewExtras {
  /** Hiện thông báo giữ để viết lại. */
  rewriteNotice: boolean;
  /** Nhận xét biên tập mở đầu, null khi không hiện. */
  elderWarning: string | null;
  /** Hiện lý do QC giữ video. */
  showHold: boolean;
  /** Hiện ô gửi góp ý viết lại. */
  showFeedback: boolean;
  /** Hiện thẻ công cụ duyệt. */
  showTools: boolean;
  /** Lý do kịch bản bị giữ, null khi chương không bị giữ. */
  scriptIssuesText: string | null;
}

/** Công cụ đã có nút riêng trong hộp Việc của bạn. */
const OWNER_BOX_TOOLS: readonly string[] = ["rerender"];

/**
 * Chọn các khối phụ của mặt duyệt: cảnh báo biên tập, góp ý viết lại, lý do giữ, công cụ.
 * @param reviewFacts - dữ kiện của video
 * @returns khối nào hiện
 */
export function describeReviewExtras(reviewFacts: ReviewExtrasInput): ReviewExtras {
  const isReviewing = REVIEW_STATUSES.includes(reviewFacts.status);
  const elderWarning = isReviewing ? reviewFacts.elderOpeningWarning : null;
  const showFeedback = !reviewFacts.editableChapter && !reviewFacts.isCompilation && isReviewing;
  const hasReviewTools = reviewFacts.tools.some((tool) => !OWNER_BOX_TOOLS.includes(tool));
  const scriptIssuesText = reviewFacts.editableChapter ? reviewFacts.scriptIssues.join(" ") : null;

  return {
    rewriteNotice: reviewFacts.slimRewriting, elderWarning, showHold: reviewFacts.canApprove, showFeedback,
    showTools: !reviewFacts.editableChapter && hasReviewTools, scriptIssuesText,
  };
}
