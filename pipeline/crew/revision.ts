import path from "node:path";
import { rm, stat } from "node:fs/promises";
import { pool } from "../ffmpeg";
import { QuotaExhaustedError } from "@/lib/ai";
import { aiUnavailableKind, GEMINI_STAGE } from "./qc-infra-failure";
import { QcShapeError, RouteUnavailableError, reviewVideoWindow, type QcWindow } from "@/lib/ai/gemini-video";
import type { VideoQc } from "@/db/schema";
import type { ChannelId } from "@/lib/crew/channel-style";
import type { DirectorShot, Edl } from "@/lib/crew/edl";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { decide, scoreVideo, loadQcThresholds, type PublishPolicy, type QcDecision, type QcThresholds } from "@/lib/crew/qc-score";
import { REQUIRED_EDITORIAL_SCORES, type QcCriterion, type QcIssue, type QcWindowVerdict } from "@/lib/crew/qc-types";
import type { TextProvider } from "@/lib/ai/types";
import { patchEdl as defaultPatchEdl, type PatchEdlInput, type PatchEdlResult } from "./film-editor";
import { machineQc as defaultMachineQc, type MachineQc, type MachineQcInput, type MachineQcProblem } from "../qc-machine";
import { makeProxy } from "../qc-proxy";
import { withUsageRole } from "@/lib/ai/usage";
import { sampledQcWindows, windowsAsRanges } from "@/lib/crew/qc-sampling";
import { qcKeyForWindow } from "./media-digest";
import { discardLosingRound } from "./round-cleanup";
import { cachedReviewer, dbVerdictCache } from "./qc-cache-store";
import { redrawVisualMatchIssues } from "./redraw-issues";
import type { Cue } from "../text";
import { CrewRecorder, type CrewJobCtx } from "../crew";

/**
 * Lỗi QC → shot bị lỗi: `issue.shotIds` nếu QC AI định vị được, không có thì suy từ shot nào chạm khoảng
 * `[issue.at, issue.until)`. Một lỗi phủ nhiều shot thì gắn vào TẤT CẢ shot đó. `minorToo=false` bỏ lỗi
 * `minor` (chỉ sửa theo lỗi `major`) — dùng khi điểm đã đạt `light` (sửa nhẹ chỉ cần qua một lượt lỗi nặng).
 */
export function issuesToShots(issues: QcIssue[], shots: { id: string; start: number; end: number }[], minorToo: boolean): Map<string, QcIssue[]> {
  const byShot = new Map<string, QcIssue[]>();
  const shotIds = new Set(shots.map((shot) => shot.id));
  for (const issue of issues) {
    if (issue.severity === "minor" && !minorToo) continue;
    const located = issue.shotIds?.filter((id) => shotIds.has(id));
    const ids = located?.length ? [...new Set(located)] : shots.filter((shot) => shot.end > issue.at && shot.start < issue.until).map((shot) => shot.id);
    for (const id of ids) {
      const list = byShot.get(id) ?? [];
      list.push(issue);
      byShot.set(id, list);
    }
  }
  return byShot;
}

/** Dựng lại các shot đổi: lịch sử dựng lại file cảnh + ghép lại; chuyện đời dựng lại nhóm timeline bằng CPU. Trả đường dẫn file video mới — PHẢI khác đường dẫn các vòng trước (xem TSDoc `RunQcAndReviseInput`), không ghi đè lên bản vòng trước. */
export type RerenderFn = (shotIds: string[], edl: Edl) => Promise<string>;
/** Vẽ lại ảnh một shot (lỗi `visualMatch`) kèm ghi chú lỗi làm prompt — không truyền thì bỏ qua bước vẽ lại. */
export type RedrawFn = (shotId: string, note: string) => Promise<void>;

/** Phần phụ thuộc gọi I/O thật — tiêm được để test dùng bản giả, không QC/dựng video thật. */
export type RunQcAndReviseDeps = {
  machineQc: (input: MachineQcInput) => Promise<MachineQc>;
  /** Chấm MỘT cửa sổ bằng QC AI trên file hiện tại; lỗi/hết quota phải tự bắt ở đây hoặc để `runQcAndRevise` bắt và tính là "skipped". */
  reviewWindow: (window: QcWindow, file: string, context: string) => Promise<QcWindowVerdict>;
  patchEdl: (input: PatchEdlInput) => Promise<PatchEdlResult>;
  /** Ép lại chính sách máy quay cảnh tranh (review vòng 2 HISTORY-FEWER-IMAGES AC-2 — `lockStillArtGroups`,
   * history-art-cache.ts) trên `Edl` Film Editor VỪA VÁ, TRƯỚC khi dựng lại — `patchEdl` không biết chính sách
   * này nên có thể đặt lại push_in/pan_right cho một phần trong nhóm cùng tranh. Kênh chuyện đời (không có
   * khoá nội dung tranh) hoặc bên gọi chưa cần chính sách này để nguyên mặc định (giữ `edl` như cũ). */
  lockStillArt: (edl: Edl) => Edl;
};

/** Đoạn mở đầu trailer (cold open, chỉ kênh lịch sử) đứng TRƯỚC narration trong `file` — trailer dựng lại từ
 * nhiều shot rút ngắn, KHÔNG giữ tỉ lệ thời gian của `shots`, nên mốc QC rơi trong đoạn này không suy được
 * đúng shot theo giây (phải gắn thẳng vào `shotIds`); mốc SAU đoạn này trừ `seconds` mới về đúng giây của
 * `shots` (xem `toNarrationIssue`). Không có cold open (chuyện đời) thì bỏ trống. */
export type ColdOpenInfo = { seconds: number; shotIds: string[] };

export type RunQcAndReviseInput = {
  videoId: number;
  channel: ChannelId;
  /** Bản dựng vòng 0 (đã dựng xong, chưa QC) — vòng sửa KHÔNG được sửa/ghi đè file này. */
  file: string;
  shots: DirectorShot[];
  edl: Edl;
  cues: Cue[];
  /** Độ dài TOÀN BỘ `file` (giây) — gồm cả cold open nếu có; QC máy so lệch thời lượng, `sampledQcWindows` chọn cửa sổ QC AI. */
  seconds: number;
  lessons: string;
  provider: TextProvider;
  /** Ngữ cảnh phong cách kênh + tiêu đề, đưa cho QC AI (xem task brief §Decisions). */
  context: string;
  coldOpen?: ColdOpenInfo;
  policy?: PublishPolicy;
  thresholds?: QcThresholds;
  manualReview?: "whole";
  /** PHẢI trả về đường dẫn file MỚI, riêng cho vòng gọi đó (vd `long.r1.mp4`) — không ghi đè `file` vòng trước,
   * để "giữ bản điểm cao nhất" (xem TSDoc đầu file) còn trỏ đúng NỘI DUNG của vòng đó, không bị vòng sau đè mất. */
  rerender: RerenderFn;
  redraw?: RedrawFn;
  /** File ảnh/clip HIỆN TẠI của shot + file tiếng: băm nội dung vào khoá cache QC. */
  mediaFilesOf?: (shotId: string) => readonly string[];
  audioFiles?: readonly string[];
  /** Xoá file của MỘT vòng (do `rerender` tạo ra) vừa bị loại — gọi NGAY khi vòng đó thua so sánh "tốt nhất",
   * để không chất file mỗi vòng trên đĩa máy runner (review round 2: runner ~14 GB). KHÔNG BAO GIỜ gọi cho
   * `file` gốc (vòng 0, bên gọi tạo ra trước khi vào vòng sửa) — chỉ cho file do `rerender` trả về. Lỗi xoá
   * chỉ cảnh báo, không làm hỏng vòng sửa.
   */
  discardRound?: (file: string) => Promise<void>;
  recorder?: CrewRecorder;
  deps?: Partial<RunQcAndReviseDeps>;
};

/** Kết quả vòng sửa — Task 12 lưu nguyên vào cột `videos.qc`; Task 11 chỉ dùng để map sang status hiện có. */
export type QcRevisionResult = {
  editorialFloor?: number;
  machinePass: boolean;
  file: string;
  decision: QcDecision;
  score: number | null;
  byCriterion: Record<QcCriterion, number | null>;
  aiCoverage: number;
  /** Xem `VideoQc.sampledWindows`. */
  sampledWindows?: [number, number][];
  /** Xem `VideoQc.aiUnavailable`. */
  aiUnavailable?: "quota" | "infrastructure";
  rounds: number;
  issues: QcIssue[];
  /** Lỗi QC MÁY của bản đang trả về (`file`) — rỗng khi QC máy đạt; dùng để ghép vào thông báo/Telegram như `historyQc` cũ. */
  machineProblems: MachineQcProblem[];
  /** Vòng sửa phải DỪNG ĐỘT NGỘT vì lỗi (QC máy/AI, patch, dựng lại — critical #5) thì ghi lại message lỗi ở
   * đây; `decision` khi đó thường là `held` nhưng không tự giải thích được LÝ DO — lớp tích hợp (Telegram/
   * `videos.error`) cần câu này để chủ kênh biết chỗ nào hỏng, không chỉ biết "held" mà không rõ vì sao. */
  errorReason?: string;
};

const DEFAULT_POLICY: PublishPolicy = "hybrid";

/**
 * Lỗi QC ở giây CỦA `file` → lỗi ở hệ quy chiếu `shots` (giây narration) để `issuesToShots`/`patchEdl` dùng
 * đúng. Lỗi rơi trong cold open (`at < coldOpen.seconds`) không suy được shot theo giây (trailer rút ngắn,
 * không giữ tỉ lệ) → gắn thẳng `shotIds` vào các shot cold open dùng, giữ `at`/`until` nguyên (không dùng để
 * suy shot nữa khi đã có `shotIds`). Lỗi sau cold open → trừ `coldOpen.seconds`, về đúng giây narration.
 */
function toNarrationIssue(issue: QcIssue, coldOpen: ColdOpenInfo | undefined): QcIssue {
  if (!coldOpen || coldOpen.seconds <= 0) return issue;
  if (issue.at < coldOpen.seconds) return { ...issue, at: 0, until: Math.max(0, issue.until - coldOpen.seconds), shotIds: issue.shotIds?.length ? issue.shotIds : coldOpen.shotIds };
  return { ...issue, at: issue.at - coldOpen.seconds, until: issue.until - coldOpen.seconds };
}

/** Bản dựng tốt nhất đã thấy qua các vòng — để `runQcAndRevise` không bao giờ trả về bản tệ hơn bản đã có. */
type BestRound = {
  editorialFloor?: number;
  missingObservation?: string;
  file: string;
  score: number | null;
  byCriterion: Record<QcCriterion, number | null>;
  aiCoverage: number;
  aiUnavailable?: "quota" | "infrastructure";
  issues: QcIssue[];
  machinePass: boolean;
  machineProblems: MachineQcProblem[];
  /** Quyết định `decide` tính ĐÚNG lúc vòng này được chấm — dùng làm quyết định cuối khi vòng sửa phải dừng
   * giữa chừng vì lỗi (không còn vòng nào mới để lấy quyết định cuối đáng tin hơn). */
  decision: QcDecision;
};

type RoundOutcome = Pick<BestRound, "score" | "machinePass" | "decision">;

function meetsQualityGate(decision: QcDecision): boolean {
  return decision === "publish" || decision === "approval";
}

function isBetter(candidate: RoundOutcome, best: BestRound | null): boolean {
  if (best === null) return true;
  if (candidate.machinePass !== best.machinePass) return candidate.machinePass;
  if (meetsQualityGate(candidate.decision) !== meetsQualityGate(best.decision)) return meetsQualityGate(candidate.decision);
  return (candidate.score ?? -Infinity) > (best.score ?? -Infinity);
}

const MAX_CONCURRENT_QC_WINDOWS = 2;
// Gemini CLI 0.65 reads MP4 inline as base64; reserve space within a 20 MiB request.
const MAX_INLINE_PROXY_BYTES = 14 * 1024 * 1024;

type WindowStage = "FFmpeg tạo proxy" | typeof GEMINI_STAGE;
type WindowFailure = QcWindow & { reason: string };

class OversizedProxyError extends Error {}

class WindowStageError extends Error {
  constructor(stage: WindowStage, cause: unknown) {
    super(stage + " · " + windowFailureReason(cause), { cause });
  }
}

function windowFailureReason(error: unknown): string {
  if (error instanceof WindowStageError) return error.message;
  if (error instanceof QuotaExhaustedError) return "hết hạn mức QC";
  if (error instanceof RouteUnavailableError) return "chưa có route QC khả dụng";
  if (error instanceof QcShapeError || error instanceof SyntaxError) return "biên bản QC sai định dạng";
  const message = error instanceof Error ? error.message : "";
  // CLI stderr có thể chứa prompt hoặc thông tin đăng nhập. Chỉ ghi các dấu hiệu lỗi đã nhận diện.
  const signatures: [RegExp, string][] = [
    [/proxy exceeds inline limit/i, "proxy vẫn quá lớn sau khi chia đoạn"],
    [/ENOSPC|no space left/i, "runner hết dung lượng đĩa"],
    [/ENOENT|no such file/i, "không tìm thấy tệp hoặc chương trình"],
    [/permission denied|EACCES/i, "không đủ quyền truy cập tệp"],
    [/invalid data found|moov atom not found/i, "không giải mã được video đầu vào"],
    [/unknown encoder/i, "FFmpeg thiếu bộ mã hóa"],
    [/project.?id|GOOGLE_CLOUD_PROJECT/i, "thiếu hoặc sai cấu hình dự án Google"],
    [/invalid_grant|đăng nhập hết hạn|unauthenticated/i, "xác thực Gemini thất bại"],
    [/không phải JSON|không có JSON/i, "Gemini không trả biên bản JSON"],
    [/timed? ?out|ETIMEDOUT/i, "hết thời gian xử lý"],
    [/ECONNRESET|EAI_AGAIN|service unavailable|bad gateway/i, "mất kết nối tạm thời"],
  ];
  if (error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name)) return "hết thời gian xử lý";
  return signatures.find(([pattern]) => pattern.test(message))?.[1] ?? "chưa nhận diện được nguyên nhân";
}

/** Giữ thứ tự các cửa sổ theo timeline dù hai worker kết thúc lệch nhau. */
async function reviewAllWindows(
  windows: QcWindow[], file: string, context: string, reviewWindow: RunQcAndReviseDeps["reviewWindow"],
) {
  type ReviewedWindow = { window: QcWindow; verdict: QcWindowVerdict | "skipped"; failure?: WindowFailure };
  // Hết hạn mức ở một đoạn thì các đoạn sau cũng hết — bỏ qua luôn, khỏi tạo proxy ~1 phút/đoạn rồi mới biết (#10013 cháy giờ job).
  let quotaHit = false;
  async function reviewPart(window: QcWindow): Promise<ReviewedWindow[]> {
    if (quotaHit) return [{ window, verdict: "skipped", failure: { ...window, reason: windowFailureReason(new QuotaExhaustedError("")) } }];
    try {
      return [{ window, verdict: await reviewWindow(window, file, context) }];
    } catch (error) {
      if (error instanceof OversizedProxyError) {
        const midpoint = (window.from + window.to) / 2;
        const first = await reviewPart({ from: window.from, to: midpoint });
        const second = await reviewPart({ from: midpoint, to: window.to });
        return [...first, ...second];
      }
      if (error instanceof QuotaExhaustedError || (error instanceof WindowStageError && error.cause instanceof QuotaExhaustedError)) quotaHit = true;
      const reason = windowFailureReason(error);
      console.warn(`QC chưa chấm ${Number(window.from.toFixed(2))}–${Number(window.to.toFixed(2))}s: ${reason}.`);
      return [{ window, verdict: "skipped", failure: { ...window, reason } }];
    }
  }
  const parts = (await pool(windows, MAX_CONCURRENT_QC_WINDOWS, reviewPart)).flat();
  return { reviewedWindows: parts.map(part => part.window), verdicts: parts.map(part => part.verdict),
    failures: parts.flatMap(part => part.failure ? [part.failure] : []) };
}

/** Dựng proxy mặc định cho QC AI (Files API/CLI thật) — vai `qc` trong sổ nhân sự, dọn proxy sau khi chấm xong dù lỗi. */
async function defaultReviewWindow(window: QcWindow, file: string, context: string): Promise<QcWindowVerdict> {
  const proxy = path.join(path.dirname(file), `qc-proxy-${window.from}-${window.to}.mp4`);
  try {
    let bytes: number;
    try {
      await makeProxy(file, proxy, window);
      bytes = (await stat(proxy)).size;
    } catch (error) {
      throw new WindowStageError("FFmpeg tạo proxy", error);
    }
    if (bytes > MAX_INLINE_PROXY_BYTES) {
      if (window.to - window.from <= 1) throw new WindowStageError("FFmpeg tạo proxy", new Error("proxy exceeds inline limit"));
      console.info(`QC · proxy ${bytes} byte vượt ngân sách gửi, chia đôi đoạn ${window.from}–${window.to}s.`);
      throw new OversizedProxyError();
    }
    const routes = crewRoutes("qc", await loadCrewOverrides().catch(() => ({})));
    const request = { proxy, window, context, routes };
    try {
      return await withUsageRole("qc", () => reviewVideoWindow(request));
    } catch (error) {
      const reason = windowFailureReason(error);
      if (!["mất kết nối tạm thời", "hết thời gian xử lý", "biên bản QC sai định dạng", "Gemini không trả biên bản JSON"].includes(reason)) throw error;
      console.warn(`QC ${window.from}s · ${reason}, thử lại đoạn này một lần.`);
      return await withUsageRole("qc", () => reviewVideoWindow(request));
    }
  } catch (error) {
    if (error instanceof WindowStageError || error instanceof OversizedProxyError) throw error;
    throw new WindowStageError(GEMINI_STAGE, error);
  } finally {
    await rm(proxy, { force: true }).catch(() => {});
  }
}

const DEFAULT_DEPS: RunQcAndReviseDeps = { machineQc: defaultMachineQc, reviewWindow: defaultReviewWindow, patchEdl: defaultPatchEdl, lockStillArt: (edl) => edl };

/** Đầu vào một vòng QC (`qcRound`) — ảnh của trạng thái vòng sửa tại thời điểm chấm, không phải vòng sửa trọn vẹn. */
type QcRoundInput = {
  file: string;
  seconds: number;
  cues: Cue[];
  context: string;
  round: number;
  policy: PublishPolicy;
  thresholds: QcThresholds;
  coldOpen?: ColdOpenInfo;
  windows: QcWindow[];
  deps: RunQcAndReviseDeps;
};

interface EditorialReviewInput {
  windows: QcWindow[];
  verdicts: (QcWindowVerdict | "skipped")[];
  passScore: number;
}

/** A low score identifies an underperforming window. Only observed defects identify a shot to edit. */
function assessEditorialWindows({ windows, verdicts, passScore }: EditorialReviewInput) {
  let minimum = Infinity;
  let complete = verdicts.length > 0;
  let repair = false;
  let missingObservation: string | undefined;
  for (const [index, verdict] of verdicts.entries()) {
    if (verdict === "skipped") {
      complete = false;
      continue;
    }
    const window = windows[index];
    for (const criterion of REQUIRED_EDITORIAL_SCORES) {
      const score = verdict.scores[criterion];
      if (score === null || !Number.isFinite(score)) {
        complete = false;
        continue;
      }
      minimum = Math.min(minimum, score);
      if (score >= passScore) continue;
      const located = verdict.issues.some(issue => issue.criterion === criterion && issue.at >= window.from &&
        issue.until <= window.to && issue.until > issue.at && issue.note.trim() && issue.suggestion.trim());
      if (located) repair = true;
      else missingObservation ??= `QC cần xem lại ${window.from}–${window.to}s: ${criterion} đạt ${score}/${passScore} nhưng thiếu mốc và ghi chú để sửa.`;
    }
  }
  const editorialFloor = complete ? minimum : undefined;
  if (repair) return { status: "repair" as const, editorialFloor, missingObservation };
  if (!complete || missingObservation) return { status: "review" as const, editorialFloor, missingObservation };
  return { status: "passed" as const, editorialFloor };
}

/** Mốc `cues` (narration) quy về giây CỦA `file` (cộng cold open đứng trước) — để QC máy so đúng với mốc thật trên file đang đo. */
function cuesInFileTime(cues: Cue[], coldOpen: ColdOpenInfo | undefined): Cue[] {
  const offset = coldOpen?.seconds ?? 0;
  return offset > 0 ? cues.map((cue) => ({ ...cue, start: cue.start + offset, end: cue.end + offset })) : cues;
}

/**
 * Một vòng QC (máy toàn bộ + AI theo cửa sổ) → chấm điểm → quyết định. Tách khỏi `runQcAndRevise` để hàm
 * chính không vượt ngưỡng độ dài; không đụng trạng thái vòng sửa (round/edl/file), chỉ đọc. Lỗi `machineQc`
 * ném thẳng lên cho `runQcAndRevise` tự quyết (ghi `qc` job fail, dừng vòng sửa an toàn).
 */
async function qcRound(o: QcRoundInput) {
  const machine = await o.deps.machineQc({ file: o.file, expectedSeconds: o.seconds, cues: cuesInFileTime(o.cues, o.coldOpen) });
  const passScore = o.thresholds.pass;
  const reviewContext = `${o.context}\nNgưỡng đạt của từng tiêu chí dựng là ${passScore}/100. Với mỗi tiêu chí bắt buộc dưới ngưỡng, ghi lỗi đã quan sát, khoảng giây và cách sửa đúng tiêu chí.`;
  const { reviewedWindows, verdicts, failures } = await reviewAllWindows(o.windows, o.file, reviewContext, o.deps.reviewWindow);
  const editorial = assessEditorialWindows({ windows: reviewedWindows, verdicts, passScore });
  const visionIssues = verdicts.flatMap((verdict) => (verdict === "skipped" ? [] : verdict.issues));
  const issues = [...visionIssues, ...machine.problems.flatMap((problem) => problem.issue ? [problem.issue] : [])];
  const { score, byCriterion, aiCoverage } = scoreVideo(verdicts, machine);
  const aiUnavailableReason = editorial.missingObservation ? undefined : aiUnavailableKind(failures);
  const decision = decide({ score, aiCoverage, aiUnavailable: aiUnavailableReason !== undefined, machinePass: machine.pass, editorialStatus: editorial.status, hasMajorIssue: issues.some((issue) => issue.severity === "major"), round: o.round, policy: o.policy, thresholds: o.thresholds });
  const failedWindow = failures[0];
  const missingObservation = editorial.missingObservation ?? (failedWindow && `QC chưa chấm ${failedWindow.from.toFixed(2)}–${failedWindow.to.toFixed(2)}s: ${failedWindow.reason}.`);
  return { windowFailures: failures, issues, score, byCriterion, aiCoverage, aiUnavailable: aiUnavailableReason, decision, editorialFloor: editorial.editorialFloor, missingObservation, machinePass: machine.pass, machineProblems: machine.problems };
}

/** Bản vòng 0 chưa kịp chấm (QC máy ném lỗi ngay ở vòng đầu) — vẫn phải trả về được MỘT bản (spec: "không bao giờ mất video"), coi như chưa qua QC nên `held` chờ xem tay. */
function fallbackBestRound(file: string): BestRound {
  const byCriterion = {} as Record<QcCriterion, number | null>;
  return { file, score: null, byCriterion, aiCoverage: 0, issues: [], machinePass: false, machineProblems: [], decision: "held" };
}

/** Persist only the verdict and findings of the retained export. */
export function videoQcFromRevision(revision: QcRevisionResult): VideoQc {
  const { machinePass, editorialFloor, decision, score, byCriterion, aiCoverage, aiUnavailable, rounds, issues, sampledWindows } = revision;
  return { machinePass, editorialFloor, decision, score, byCriterion, aiCoverage, ...(sampledWindows ? { sampledWindows } : {}), ...(aiUnavailable ? { aiUnavailable } : {}), rounds, issues };
}

async function recordQcOutcome(job: Awaited<ReturnType<CrewRecorder["start"]>>, outcome: Awaited<ReturnType<typeof qcRound>>) {
  const { score, decision, issues, aiCoverage, machinePass, machineProblems } = outcome;
  const details = { windowFailures: outcome.windowFailures, score, issues, machineProblems, aiCoverage, aiUnavailable: outcome.aiUnavailable, machinePass, editorialFloor: outcome.editorialFloor, missingObservation: outcome.missingObservation };
  if (meetsQualityGate(decision)) {
    const summary = score === null ? "QC AI chưa chấm được do hạ tầng — chỉ có QC máy, chờ chủ kênh duyệt" : `QC đạt ${score}/100`;
    await job.done({ summary, score: score ?? undefined, output: details });
    return;
  }
  const issue = issues.find(({ severity }) => severity === "major") ?? issues[0];
  const reason = issue ? `${issue.at}–${issue.until}s: ${issue.note}` : machineProblems[0]?.note;
  const reviewIncomplete = aiCoverage < 1 || score === null || Boolean(outcome.missingObservation);
  const stage = reviewIncomplete && !reason ? "QC cần xem lại bản xuất" : "Trả về sản xuất";
  await job.returned(`${stage} · ${reason ?? outcome.windowFailures[0]?.reason ?? outcome.missingObservation ?? `QC ${score ?? "chưa có điểm"}`}`, details);
}

type FinalExportReview = Pick<RunQcAndReviseInput, "file" | "videoId" | "channel" | "context" | "seconds" | "cues" | "policy" | "thresholds">;

/** Audit the delivered bitstream when packaging, joining or transcoding creates a new export. */
export async function reviewFinalExport(exportReview: FinalExportReview): Promise<QcRevisionResult> {
  const job = await new CrewRecorder().start("qc", { videoId: exportReview.videoId });
  try {
    const windows = sampledQcWindows(exportReview.seconds);
    const checked = await qcRound({
      ...exportReview, policy: exportReview.policy ?? DEFAULT_POLICY, thresholds: exportReview.thresholds ?? await loadQcThresholds(),
      windows, round: 0, deps: DEFAULT_DEPS,
    });
    const decision = terminalDecisionOf(checked.decision);
    await recordQcOutcome(job, checked);
    return { ...checked, file: exportReview.file, rounds: 0, decision, sampledWindows: windowsAsRanges(windows), errorReason: checked.missingObservation };
  } catch (error) {
    await job.fail(error);
    return { ...fallbackBestRound(exportReview.file), rounds: 0, errorReason: error instanceof Error ? error.message : String(error) };
  }
}

/** Quyết định dừng vòng sửa giữa chừng vì lỗi (critical #5): dùng quyết định của bản tốt nhất ĐÃ CÓ nếu đó là
 * một trạng thái DỪNG thật (khác `revise`/`light_fix` — hai giá trị này chỉ có nghĩa khi còn vòng sau để tiếp
 * tục sửa); không có bản nào, hoặc bản đó vẫn đang "revise"/"light_fix" (dừng đột ngột giữa vòng), thì `held`. */
function terminalDecisionOf(candidate: QcDecision | undefined): QcDecision {
  if (candidate === undefined || candidate === "revise" || candidate === "light_fix") return "held";
  return candidate;
}

/**
 * Vòng sửa QC → Film Editor → dựng lại đoạn lỗi (spec §8.3, xem TSDoc đầu file). Trả bản dựng tốt nhất đã
 * thấy (`file`/`score`/`byCriterion`/`aiCoverage`/`issues`/`machineProblems` đi cùng bản đó) và quyết định CUỐI
 * của vòng sửa (`decision`) — luôn là một trạng thái DỪNG (không bao giờ leak `revise`/`light_fix` ra ngoài):
 * hết vòng/không định vị được shot để vá/lỗi giữa chừng đều quy về `held` nếu vòng cuối chưa tự quyết được
 * trạng thái dừng nào khác. Không tìm được shot nào để vá hoặc BẤT KỲ lỗi nào giữa vòng sửa (QC máy/AI, patch,
 * dựng lại) đều dừng vòng sửa NGAY, giữ bản tốt nhất đã có — không bao giờ ném lỗi làm mất video đã dựng.
 */
export async function runQcAndRevise(o: RunQcAndReviseInput): Promise<QcRevisionResult> { // clean-scan-allow: tên hàm do brief chốt verbatim (task-11-brief.md)
  const deps: RunQcAndReviseDeps = { ...DEFAULT_DEPS, ...o.deps };
  const policy = o.policy ?? DEFAULT_POLICY;
  const recorder = o.recorder ?? new CrewRecorder();
  const ctx: CrewJobCtx = { videoId: o.videoId };
  const windows = sampledQcWindows(o.seconds);

  let file = o.file;
  let edl = o.edl;
  const thresholds = o.thresholds ?? await loadQcThresholds();
  let round = 0;
  let best: BestRound | null = null;
  const redrawn = new Map<string, string>();
  let decision: QcDecision = "held";
  let errorReason: string | undefined;

  while (true) {
    let qcJob: Awaited<ReturnType<CrewRecorder["start"]>> | undefined;
    let outcome: Awaited<ReturnType<typeof qcRound>>;
    try {
      qcJob = await recorder.start("qc", ctx, round + 1);
      outcome = await qcRound({ file, seconds: o.seconds, cues: o.cues, context: o.context, round, policy, thresholds, coldOpen: o.coldOpen, windows, deps: { ...deps, reviewWindow: cachedReviewer(deps.reviewWindow, dbVerdictCache, (window, context) => qcKeyForWindow({ videoId: o.videoId, edl, shots: o.shots, cues: o.cues, coldSeconds: o.coldOpen?.seconds ?? 0, mediaFilesOf: o.mediaFilesOf, audioFiles: o.audioFiles }, window, context)) } });
    } catch (e) {
      await qcJob?.fail(e);
      errorReason = e instanceof Error ? e.message : String(e);
      console.warn(`⚠ Vòng sửa QC lỗi khi chấm vòng ${round} (QC máy/AI) — dừng vòng sửa, giữ bản tốt nhất đã có: ${errorReason}`);
      decision = terminalDecisionOf(best?.decision);
      break;
    }
    decision = outcome.decision;
    await recordQcOutcome(qcJob, outcome);

    const previousBestFile = best?.file;
    if (isBetter(outcome, best)) {
      best = { file, editorialFloor: outcome.editorialFloor, missingObservation: outcome.missingObservation, score: outcome.score, byCriterion: outcome.byCriterion, aiCoverage: outcome.aiCoverage, aiUnavailable: outcome.aiUnavailable, issues: outcome.issues, machinePass: outcome.machinePass, machineProblems: outcome.machineProblems, decision };
      // Vòng cũ vừa bị bản này vượt qua → không còn cần giữ trên đĩa nữa (bản vòng 0 do bên gọi tạo, không xoá).
      if (previousBestFile !== undefined && previousBestFile !== o.file) await discardLosingRound(o.discardRound, previousBestFile);
    } else if (file !== o.file) {
      // Vòng này thua ngay khi vừa chấm xong → xoá ngay, không chờ vòng sau.
      await discardLosingRound(o.discardRound, file);
    }
    if (o.manualReview) {
      decision = terminalDecisionOf(best?.decision);
      break;
    }
    if (decision !== "revise" && decision !== "light_fix") {
      // I4: bản giữ lại (`best`) có thể KHÁC bản vừa chấm ở vòng CUỐI này (vd vòng cuối tệ hơn, bị loại ngay
      // trên) — quyết định trả ra phải khớp với bản ĐANG GIỮ, không phải "nhãn" của vòng cuối (lỗi review
      // round 2: trả "reject" của vòng cuối dù file giữ lại là vòng trước, vẫn còn tốt — phải `held` thay vì
      // "reject" một bản chưa từng bị QC chấm "reject").
      if (best!.file !== file) decision = terminalDecisionOf(best!.decision);
      break;
    }

    const minorToo = !outcome.issues.some((issue) => issue.severity === "major") || (outcome.score ?? 0) < thresholds.light;
    const narrationIssues = outcome.issues.map((issue) => toNarrationIssue(issue, o.coldOpen));
    const byShot = issuesToShots(narrationIssues, o.shots, minorToo);
    const affectedIds = [...byShot.keys()];
    if (affectedIds.length === 0) {
      errorReason = "Cần QC định vị cảnh lỗi trước khi giao lại cho sản xuất.";
      decision = "held"; // không định vị được shot nào để vá tiếp — dừng, KHÔNG để lộ "revise"/"light_fix" ra ngoài (đã hết cách sửa).
      break;
    }

    try {
      await redrawVisualMatchIssues(byShot, o.redraw, redrawn);
      const filmEditorJob = await recorder.start("film-editor", ctx, round + 1);
      let patched: PatchEdlResult;
      try {
        patched = await deps.patchEdl({ edl, issues: [...new Set([...byShot.values()].flat())], shots: o.shots, cues: o.cues, channel: o.channel, seconds: o.seconds, lessons: o.lessons, provider: o.provider });
      } catch (e) {
        await filmEditorJob.fail(e);
        throw e;
      }
      // Shot/lời kể Analyst cần đọc lại giờ sống ở vai `director` (Task 14, output gọn hơn) — film-editor ở
      // đây chỉ ghi EDL đã vá, KHÔNG gộp `directorShots` vào (video dài sẽ vượt `capOutput` 200 KB, cắt mất
      // cả EDL).
      if (patched.failed) {
        errorReason = `Film Editor chưa sửa được các cảnh ${affectedIds.join(", ")}.`;
        await filmEditorJob.returned(errorReason);
        decision = "held";
        break;
      }
      await filmEditorJob.done({ summary: `Vá ${affectedIds.length} shot`, output: patched.edl });
      // Review vòng 2 AC-2: patchEdl không biết chính sách máy quay cảnh tranh — ép lại TRƯỚC khi dựng lại
      // (`rerender`), không chỉ log `patched.edl` gốc, để phần Film Editor vừa vá không lộ zoom/pan ra pixel.
      edl = deps.lockStillArt(patched.edl);
      file = await o.rerender(affectedIds, edl);
    } catch (e) {
      errorReason = e instanceof Error ? e.message : String(e);
      console.warn(`⚠ Vòng sửa QC lỗi khi vá/dựng lại ở vòng ${round} (redraw/patch/rerender) — dừng vòng sửa, giữ bản tốt nhất đã có: ${errorReason}`);
      decision = terminalDecisionOf(best?.decision);
      break;
    }
    round++;
  }

  const kept = best ?? fallbackBestRound(o.file);
  return { file: kept.file, editorialFloor: kept.editorialFloor, machinePass: kept.machinePass, decision, score: kept.score, byCriterion: kept.byCriterion, aiCoverage: kept.aiCoverage, aiUnavailable: kept.aiUnavailable, rounds: round, sampledWindows: windowsAsRanges(windows), issues: kept.issues, machineProblems: kept.machineProblems, errorReason: errorReason ?? kept.missingObservation };
}
