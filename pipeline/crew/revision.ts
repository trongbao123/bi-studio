// Vòng sửa QC → Film Editor → dựng lại đoạn lỗi (spec §8.3): QC máy toàn bộ + QC AI (vòng 0 mọi cửa sổ, vòng
// sau chỉ cửa sổ ±15s quanh shot vừa sửa) → `decide` → `revise`/`light_fix` thì vá EDL + (visualMatch) vẽ lại
// ảnh → dựng lại CHỈ các shot đổi → lặp tối đa `MAX_REVISION_ROUNDS`. Giữ bản điểm cao nhất qua các vòng — không
// bao giờ trả về bản tệ hơn bản đã có. File gọi I/O (QC máy/AI, dựng lại, ghi crew_jobs) qua dependency tiêm
// vào `deps` — không phải policy/util thuần, nên được `await` trực tiếp.
import path from "node:path";
import { rm } from "node:fs/promises";
import { qcWindows, reviewVideoWindow, type QcWindow } from "@/lib/ai/gemini-video";
import type { ChannelId } from "@/lib/crew/channel-style";
import type { DirectorShot, Edl } from "@/lib/crew/edl";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import { decide, scoreVideo, DEFAULT_QC_THRESHOLDS, type PublishPolicy, type QcDecision, type QcThresholds } from "@/lib/crew/qc-score";
import type { QcCriterion, QcIssue, QcWindowVerdict } from "@/lib/crew/qc-types";
import type { TextProvider } from "@/lib/ai/types";
import { patchEdl as defaultPatchEdl, type PatchEdlInput, type PatchEdlResult } from "./film-editor";
import { machineQc as defaultMachineQc, type MachineQc, type MachineQcInput } from "../qc-machine";
import { makeProxy } from "../qc-proxy";
import type { Cue } from "../text";
import { CrewRecorder, type CrewJobCtx } from "../crew";

/** Cửa sổ QC lân cận quanh shot vừa sửa (spec §8.3) — ngoài biên này giữ verdict QC AI cũ của vòng trước. */
const REVISION_WINDOW_MARGIN_SECONDS = 15;

/**
 * Lỗi QC → shot bị lỗi: `issue.shotIds` nếu QC AI định vị được, không có thì suy từ shot nào chạm khoảng
 * `[issue.at, issue.until)`. Một lỗi phủ nhiều shot thì gắn vào TẤT CẢ shot đó. `minorToo=false` bỏ lỗi
 * `minor` (chỉ sửa theo lỗi `major`) — dùng khi điểm đã đạt `light` (sửa nhẹ chỉ cần qua một lượt lỗi nặng).
 */
export function issuesToShots(issues: QcIssue[], shots: { id: string; start: number; end: number }[], minorToo: boolean): Map<string, QcIssue[]> {
  const byShot = new Map<string, QcIssue[]>();
  for (const issue of issues) {
    if (issue.severity === "minor" && !minorToo) continue;
    const ids = issue.shotIds?.length ? issue.shotIds : shots.filter((shot) => shot.end > issue.at && shot.start < issue.until).map((shot) => shot.id);
    for (const id of ids) {
      const list = byShot.get(id) ?? [];
      list.push(issue);
      byShot.set(id, list);
    }
  }
  return byShot;
}

/** Dựng lại các shot đổi: lịch sử dựng lại file cảnh + ghép lại; chuyện đời dựng lại nhóm timeline bằng CPU. Trả đường dẫn file video mới. */
export type RerenderFn = (shotIds: string[], edl: Edl) => Promise<string>;
/** Vẽ lại ảnh một shot (lỗi `visualMatch`) kèm ghi chú lỗi làm prompt — không truyền thì bỏ qua bước vẽ lại. */
export type RedrawFn = (shotId: string, note: string) => Promise<void>;

/** Phần phụ thuộc gọi I/O thật — tiêm được để test dùng bản giả, không QC/dựng video thật. */
export type RunQcAndReviseDeps = {
  machineQc: (input: MachineQcInput) => Promise<MachineQc>;
  /** Chấm MỘT cửa sổ bằng QC AI trên file hiện tại; lỗi/hết quota phải tự bắt ở đây hoặc để `runQcAndRevise` bắt và tính là "skipped". */
  reviewWindow: (window: QcWindow, file: string, context: string) => Promise<QcWindowVerdict>;
  patchEdl: (input: PatchEdlInput) => Promise<PatchEdlResult>;
};

export type RunQcAndReviseInput = {
  videoId: number;
  channel: ChannelId;
  file: string;
  shots: DirectorShot[];
  edl: Edl;
  cues: Cue[];
  /** Độ dài video kỳ vọng (giây) — QC máy so lệch thời lượng, `qcWindows` chia cửa sổ QC AI. */
  seconds: number;
  lessons: string;
  provider: TextProvider;
  /** Ngữ cảnh phong cách kênh + tiêu đề, đưa cho QC AI (xem task brief §Decisions). */
  context: string;
  policy?: PublishPolicy;
  thresholds?: QcThresholds;
  rerender: RerenderFn;
  redraw?: RedrawFn;
  recorder?: CrewRecorder;
  deps?: Partial<RunQcAndReviseDeps>;
};

/** Kết quả vòng sửa — Task 12 lưu nguyên vào cột `videos.qc`; Task 11 chỉ dùng để map sang status hiện có. */
export type QcRevisionResult = {
  file: string;
  decision: QcDecision;
  score: number | null;
  byCriterion: Record<QcCriterion, number | null>;
  aiCoverage: number;
  rounds: number;
  issues: QcIssue[];
};

const DEFAULT_POLICY: PublishPolicy = "hybrid";

/** Cửa sổ QC `window` có giao với khoảng lân cận shot vừa sửa `range` hay không — biên nửa-mở giống `shotsOverlapping`. */
function windowNeedsReview(window: QcWindow, range: { from: number; to: number } | null): boolean {
  if (!range) return true;
  return window.to > range.from && window.from < range.to;
}

/** Khoảng `[min(start), max(end)]` của các shot vừa vá, nới rộng `REVISION_WINDOW_MARGIN_SECONDS` mỗi bên — cửa sổ QC AI ngoài khoảng này giữ verdict vòng trước. */
function affectedRangeOf(shotIds: string[], shots: DirectorShot[]): { from: number; to: number } | null {
  const affected = shots.filter((shot) => shotIds.includes(shot.id));
  if (!affected.length) return null;
  return {
    from: Math.min(...affected.map((shot) => shot.start)) - REVISION_WINDOW_MARGIN_SECONDS,
    to: Math.max(...affected.map((shot) => shot.end)) + REVISION_WINDOW_MARGIN_SECONDS,
  };
}

/** Bản dựng tốt nhất đã thấy qua các vòng — để `runQcAndRevise` không bao giờ trả về bản điểm thấp hơn bản trước. */
type BestRound = { file: string; score: number | null; byCriterion: Record<QcCriterion, number | null>; aiCoverage: number; issues: QcIssue[] };

/** `a` có điểm cao hơn `best` (đã có) không — `null` (chưa chấm được) luôn thua một điểm số thật. */
function isBetter(score: number | null, best: BestRound | null): boolean {
  if (best === null) return true;
  return (score ?? -Infinity) > (best.score ?? -Infinity);
}

/** QC AI từng cửa sổ: cửa sổ cần soát lại (vòng 0 hoặc nằm trong khoảng vừa vá) thì gọi `reviewWindow`, lỗi/hết quota tính là "skipped"; cửa sổ khác giữ verdict vòng trước. */
async function reviewAllWindows(
  windows: QcWindow[],
  previous: (QcWindowVerdict | "skipped")[],
  range: { from: number; to: number } | null,
  file: string,
  context: string,
  reviewWindow: RunQcAndReviseDeps["reviewWindow"],
): Promise<(QcWindowVerdict | "skipped")[]> {
  return Promise.all(
    windows.map(async (window, i) => {
      if (!windowNeedsReview(window, range)) return previous[i];
      try {
        return await reviewWindow(window, file, context);
      } catch {
        return "skipped" as const;
      }
    }),
  );
}

/** Ảnh lại shot có lỗi `visualMatch` (Image Artist vẽ lại theo ghi chú lỗi) — không có `redraw` thì bỏ qua, chỉ vá EDL. */
async function redrawVisualMatchIssues(byShot: Map<string, QcIssue[]>, redraw: RedrawFn | undefined): Promise<void> {
  if (!redraw) return;
  for (const [shotId, issues] of byShot) {
    const visual = issues.find((issue) => issue.criterion === "visualMatch");
    if (visual) await redraw(shotId, visual.note);
  }
}

/** Dựng proxy mặc định cho QC AI (Files API/CLI thật) — vai `qc` trong sổ nhân sự, dọn proxy sau khi chấm xong dù lỗi. */
async function defaultReviewWindow(window: QcWindow, file: string, context: string): Promise<QcWindowVerdict> {
  const proxy = path.join(path.dirname(file), `qc-proxy-${window.from}-${window.to}.mp4`);
  await makeProxy(file, proxy, window);
  try {
    const routes = crewRoutes("qc", await loadCrewOverrides().catch(() => ({})));
    return await reviewVideoWindow({ proxy, window, context, routes });
  } finally {
    await rm(proxy, { force: true }).catch(() => {});
  }
}

const DEFAULT_DEPS: RunQcAndReviseDeps = { machineQc: defaultMachineQc, reviewWindow: defaultReviewWindow, patchEdl: defaultPatchEdl };

/** Đầu vào một vòng QC (`qcRound`) — ảnh của trạng thái vòng sửa tại thời điểm chấm, không phải vòng sửa trọn vẹn. */
type QcRoundInput = {
  file: string;
  seconds: number;
  cues: Cue[];
  context: string;
  round: number;
  policy: PublishPolicy;
  thresholds?: QcThresholds;
  windows: QcWindow[];
  previousVerdicts: (QcWindowVerdict | "skipped")[];
  range: { from: number; to: number } | null;
  deps: RunQcAndReviseDeps;
};

/**
 * Một vòng QC (máy toàn bộ + AI theo cửa sổ) → chấm điểm → quyết định. Tách khỏi `runQcAndRevise` để hàm
 * chính không vượt ngưỡng độ dài; không đụng trạng thái vòng sửa (round/edl/file), chỉ đọc.
 */
async function qcRound(o: QcRoundInput) {
  const machine = await o.deps.machineQc({ file: o.file, expectedSeconds: o.seconds, cues: o.cues });
  const verdicts = await reviewAllWindows(o.windows, o.previousVerdicts, o.range, o.file, o.context, o.deps.reviewWindow);
  const issues = verdicts.flatMap((verdict) => (verdict === "skipped" ? [] : verdict.issues));
  const { score, byCriterion, aiCoverage } = scoreVideo(verdicts, machine);
  const decision = decide({ score, aiCoverage, machinePass: machine.pass, round: o.round, policy: o.policy, thresholds: o.thresholds });
  return { verdicts, issues, score, byCriterion, aiCoverage, decision };
}

/**
 * Vòng sửa QC → Film Editor → dựng lại đoạn lỗi (spec §8.3, xem TSDoc đầu file). Trả bản dựng tốt nhất đã
 * thấy (`file`/`score`/`byCriterion`/`aiCoverage`/`issues` đi cùng bản đó) và quyết định CUỐI của vòng sửa
 * (`decision`, có thể khác bản tốt nhất nếu vòng cuối tệ hơn — vd `held` sau khi hết vòng mà bản tốt nhất vẫn
 * chưa đạt ngưỡng). Không tìm được shot nào để vá (lỗi không định vị được shot nào) thì dừng vòng sửa luôn,
 * tránh lặp vô ích khi không có gì để sửa.
 */
export async function runQcAndRevise(o: RunQcAndReviseInput): Promise<QcRevisionResult> { // clean-scan-allow: tên hàm do brief chốt verbatim (task-11-brief.md)
  const deps: RunQcAndReviseDeps = { ...DEFAULT_DEPS, ...o.deps };
  const policy = o.policy ?? DEFAULT_POLICY;
  const recorder = o.recorder ?? new CrewRecorder();
  const ctx: CrewJobCtx = { videoId: o.videoId };
  const windows = qcWindows(o.seconds);

  let file = o.file;
  let edl = o.edl;
  let verdicts: (QcWindowVerdict | "skipped")[] = windows.map(() => "skipped");
  let range: { from: number; to: number } | null = null;
  let round = 0;
  let best: BestRound | null = null;
  let decision: QcDecision = "held";

  while (true) {
    const qcJob = await recorder.start("qc", ctx, round + 1);
    const outcome = await qcRound({ file, seconds: o.seconds, cues: o.cues, context: o.context, round, policy, thresholds: o.thresholds, windows, previousVerdicts: verdicts, range, deps });
    verdicts = outcome.verdicts;
    decision = outcome.decision;
    await qcJob.done({ summary: `điểm ${outcome.score ?? "chưa chấm"} — ${decision}`, score: outcome.score ?? undefined });

    if (isBetter(outcome.score, best)) best = { file, score: outcome.score, byCriterion: outcome.byCriterion, aiCoverage: outcome.aiCoverage, issues: outcome.issues };
    if (decision !== "revise" && decision !== "light_fix") break;

    const lightThreshold = o.thresholds?.light ?? DEFAULT_QC_THRESHOLDS.light;
    const minorToo = (outcome.score ?? 0) < lightThreshold;
    const byShot = issuesToShots(outcome.issues, o.shots, minorToo);
    const affectedIds = [...byShot.keys()];
    if (affectedIds.length === 0) break;

    await redrawVisualMatchIssues(byShot, o.redraw);
    const filmEditorJob = await recorder.start("film-editor", ctx, round + 1);
    const patched = await deps.patchEdl({ edl, issues: [...new Set([...byShot.values()].flat())], shots: o.shots, cues: o.cues, channel: o.channel, seconds: o.seconds, lessons: o.lessons, provider: o.provider });
    if (patched.failed) await filmEditorJob.returned(`Vá ${affectedIds.length} shot lỗi — AI không trả được bản sửa, giữ EDL cũ`);
    else await filmEditorJob.done({ summary: `Vá ${affectedIds.length} shot`, output: patched.edl });
    edl = patched.edl;

    file = await o.rerender(affectedIds, edl);
    range = affectedRangeOf(affectedIds, o.shots);
    round++;
  }

  if (!best) throw new Error("runQcAndRevise: chưa chấm được vòng nào"); // không thể xảy ra (vòng đầu luôn gán `best`), giữ TypeScript yên tâm
  return { file: best.file, decision, score: best.score, byCriterion: best.byCriterion, aiCoverage: best.aiCoverage, rounds: round, issues: best.issues };
}
