// Vòng sửa QC → Film Editor → dựng lại đoạn lỗi (spec §8.3): QC máy toàn bộ + QC AI (vòng 0 mọi cửa sổ, vòng
// sau chỉ cửa sổ ±15s quanh shot vừa sửa) → `decide` → `revise`/`light_fix` thì vá EDL + (visualMatch) vẽ lại
// ảnh → dựng lại CHỈ các shot đổi → lặp tối đa `MAX_REVISION_ROUNDS`. Giữ bản điểm cao nhất qua các vòng — không
// bao giờ trả về bản tệ hơn bản đã có (ưu tiên bản QC MÁY đạt trước, điểm AI chỉ so khi cùng đạt/cùng trượt).
// Lỗi ở BẤT KỲ bước nào trong vòng sửa (QC máy/AI, patch, dựng lại) không được làm mất video đã dựng được —
// bắt lỗi, cảnh báo, dừng vòng sửa, trả về bản tốt nhất đã có (ít nhất là bản vòng 0). File gọi I/O (QC máy/AI,
// dựng lại, ghi crew_jobs) qua dependency tiêm vào `deps` — không phải policy/util thuần, nên được `await` trực tiếp.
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
import { machineQc as defaultMachineQc, type MachineQc, type MachineQcInput, type MachineQcProblem } from "../qc-machine";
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
};

/** Đoạn mở đầu trailer (cold open, chỉ kênh lịch sử) đứng TRƯỚC narration trong `file` — trailer dựng lại từ
 * nhiều shot rút ngắn, KHÔNG giữ tỉ lệ thời gian của `shots`, nên mốc QC rơi trong đoạn này không suy được
 * đúng shot theo giây (phải gắn thẳng vào `shotIds`); mốc SAU đoạn này trừ `seconds` mới về đúng giây của
 * `shots` (xem `toNarrationIssue`/`fileRangeFor`). Không có cold open (chuyện đời) thì bỏ trống. */
export type ColdOpenInfo = { seconds: number; shotIds: string[] };

export type RunQcAndReviseInput = {
  videoId: number;
  channel: ChannelId;
  /** Bản dựng vòng 0 (đã dựng xong, chưa QC) — vòng sửa KHÔNG được sửa/ghi đè file này. */
  file: string;
  shots: DirectorShot[];
  edl: Edl;
  cues: Cue[];
  /** Độ dài TOÀN BỘ `file` (giây) — gồm cả cold open nếu có; QC máy so lệch thời lượng, `qcWindows` chia cửa sổ QC AI. */
  seconds: number;
  lessons: string;
  provider: TextProvider;
  /** Ngữ cảnh phong cách kênh + tiêu đề, đưa cho QC AI (xem task brief §Decisions). */
  context: string;
  coldOpen?: ColdOpenInfo;
  policy?: PublishPolicy;
  thresholds?: QcThresholds;
  manualReview?: { from: number; to: number } | "whole";
  /** PHẢI trả về đường dẫn file MỚI, riêng cho vòng gọi đó (vd `long.r1.mp4`) — không ghi đè `file` vòng trước,
   * để "giữ bản điểm cao nhất" (xem TSDoc đầu file) còn trỏ đúng NỘI DUNG của vòng đó, không bị vòng sau đè mất. */
  rerender: RerenderFn;
  redraw?: RedrawFn;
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
  file: string;
  decision: QcDecision;
  score: number | null;
  byCriterion: Record<QcCriterion, number | null>;
  aiCoverage: number;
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

/** Cửa sổ QC `window` có giao với khoảng lân cận shot vừa sửa `range` hay không — biên nửa-mở giống `shotsOverlapping`. */
function windowNeedsReview(window: QcWindow, range: { from: number; to: number } | null): boolean {
  if (!range) return true;
  return window.to > range.from && window.from < range.to;
}

/** Khoảng `[min(start), max(end)]` (giây NARRATION, hệ quy chiếu của `shots`) của các shot vừa vá, nới rộng `REVISION_WINDOW_MARGIN_SECONDS` mỗi bên. */
function affectedRangeOf(shotIds: string[], shots: DirectorShot[]): { from: number; to: number } | null {
  const affected = shots.filter((shot) => shotIds.includes(shot.id));
  if (!affected.length) return null;
  return {
    from: Math.min(...affected.map((shot) => shot.start)) - REVISION_WINDOW_MARGIN_SECONDS,
    to: Math.max(...affected.map((shot) => shot.end)) + REVISION_WINDOW_MARGIN_SECONDS,
  };
}

/**
 * Khoảng cần QC AI soát lại, theo giây CỦA `file` (có cold open đứng trước narration) — khác hệ quy chiếu với
 * `affectedRangeOf` (giây narration của `shots`). Shot vừa vá nằm trong narration thì cộng `coldOpen.seconds`
 * để quy đổi; shot đó CŨNG xuất hiện trong cold open (`coldOpen.shotIds`) thì cộng luôn cả đoạn `[0, coldOpen.seconds]`
 * — cold open dựng lại từ shot đó khi `rerender` ghép lại toàn bộ hậu kỳ (xem task-11-report.md §Cold-open).
 */
function fileRangeFor(shotIds: string[], shots: DirectorShot[], coldOpen: ColdOpenInfo | undefined): { from: number; to: number } | null {
  const narrationRange = affectedRangeOf(shotIds, shots);
  const offset = coldOpen?.seconds ?? 0;
  const touchesColdOpen = Boolean(coldOpen && shotIds.some((id) => coldOpen.shotIds.includes(id)));
  const froms: number[] = [];
  const tos: number[] = [];
  if (narrationRange) {
    froms.push(narrationRange.from + offset);
    tos.push(narrationRange.to + offset);
  }
  if (touchesColdOpen) {
    froms.push(0);
    tos.push(offset);
  }
  return froms.length ? { from: Math.min(...froms), to: Math.max(...tos) } : null;
}

/**
 * Lỗi QC ở giây CỦA `file` → lỗi ở hệ quy chiếu `shots` (giây narration) để `issuesToShots`/`patchEdl` dùng
 * đúng. Lỗi rơi trong cold open (`at < coldOpen.seconds`) không suy được shot theo giây (trailer rút ngắn,
 * không giữ tỉ lệ) → gắn thẳng `shotIds` vào các shot cold open dùng, giữ `at`/`until` nguyên (không dùng để
 * suy shot nữa khi đã có `shotIds`). Lỗi sau cold open → trừ `coldOpen.seconds`, về đúng giây narration.
 */
function toNarrationIssue(issue: QcIssue, coldOpen: ColdOpenInfo | undefined): QcIssue {
  if (!coldOpen || coldOpen.seconds <= 0) return issue;
  if (issue.at < coldOpen.seconds) return { ...issue, shotIds: issue.shotIds?.length ? issue.shotIds : coldOpen.shotIds };
  return { ...issue, at: issue.at - coldOpen.seconds, until: issue.until - coldOpen.seconds };
}

/** Bản dựng tốt nhất đã thấy qua các vòng — để `runQcAndRevise` không bao giờ trả về bản tệ hơn bản đã có. */
type BestRound = {
  file: string;
  score: number | null;
  byCriterion: Record<QcCriterion, number | null>;
  aiCoverage: number;
  issues: QcIssue[];
  machinePass: boolean;
  machineProblems: MachineQcProblem[];
  /** Quyết định `decide` tính ĐÚNG lúc vòng này được chấm — dùng làm quyết định cuối khi vòng sửa phải dừng
   * giữa chừng vì lỗi (không còn vòng nào mới để lấy quyết định cuối đáng tin hơn). */
  decision: QcDecision;
};

/** Phần của `BestRound` đủ để so sánh "vòng nào tốt hơn" (xem `isBetter`) — không cần cả bản ghi đầy đủ. */
type RoundOutcome = Pick<BestRound, "score" | "machinePass">;

/**
 * `candidate` có đáng giữ hơn `best` (đã có) không: bản QC MÁY ĐẠT luôn thắng bản trượt, BẤT KỂ điểm AI
 * (spec §8.1 — QC máy là lớp chặn cứng, không thể để điểm AI cao che lỗi kỹ thuật thật); cùng đạt/cùng trượt
 * thì so điểm AI (`null` — chưa chấm được AI — luôn thua một điểm số thật).
 */
function isBetter(candidate: RoundOutcome, best: BestRound | null): boolean {
  if (best === null) return true;
  if (candidate.machinePass !== best.machinePass) return candidate.machinePass;
  return (candidate.score ?? -Infinity) > (best.score ?? -Infinity);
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
  coldOpen?: ColdOpenInfo;
  windows: QcWindow[];
  previousVerdicts: (QcWindowVerdict | "skipped")[];
  range: { from: number; to: number } | null;
  deps: RunQcAndReviseDeps;
};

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
  const verdicts = await reviewAllWindows(o.windows, o.previousVerdicts, o.range, o.file, o.context, o.deps.reviewWindow);
  const issues = verdicts.flatMap((verdict) => (verdict === "skipped" ? [] : verdict.issues));
  const { score, byCriterion, aiCoverage } = scoreVideo(verdicts, machine);
  const decision = decide({ score, aiCoverage, machinePass: machine.pass, round: o.round, policy: o.policy, thresholds: o.thresholds });
  return { verdicts, issues, score, byCriterion, aiCoverage, decision, machinePass: machine.pass, machineProblems: machine.problems };
}

/** Bản vòng 0 chưa kịp chấm (QC máy ném lỗi ngay ở vòng đầu) — vẫn phải trả về được MỘT bản (spec: "không bao giờ mất video"), coi như chưa qua QC nên `held` chờ xem tay. */
function fallbackBestRound(file: string): BestRound {
  const byCriterion = {} as Record<QcCriterion, number | null>;
  return { file, score: null, byCriterion, aiCoverage: 0, issues: [], machinePass: false, machineProblems: [], decision: "held" };
}

/** Quyết định dừng vòng sửa giữa chừng vì lỗi (critical #5): dùng quyết định của bản tốt nhất ĐÃ CÓ nếu đó là
 * một trạng thái DỪNG thật (khác `revise`/`light_fix` — hai giá trị này chỉ có nghĩa khi còn vòng sau để tiếp
 * tục sửa); không có bản nào, hoặc bản đó vẫn đang "revise"/"light_fix" (dừng đột ngột giữa vòng), thì `held`. */
function terminalDecisionOf(candidate: QcDecision | undefined): QcDecision {
  if (candidate === undefined || candidate === "revise" || candidate === "light_fix") return "held";
  return candidate;
}

/** Xoá (best-effort) file một vòng vừa bị loại — không bao giờ ném, lỗi xoá chỉ cảnh báo (xem TSDoc `RunQcAndReviseInput.discardRound`). */
async function discardLosingRound(discardRound: RunQcAndReviseInput["discardRound"], file: string): Promise<void> {
  if (!discardRound) return;
  try {
    await discardRound(file);
  } catch (e) {
    console.warn(`⚠ Không xoá được file vòng sửa bị loại (${file}): ${e instanceof Error ? e.message : e}`);
  }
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
  const windows = qcWindows(o.seconds);

  let file = o.file;
  let edl = o.edl;
  let verdicts: (QcWindowVerdict | "skipped")[] = windows.map(() => "skipped");
  let range = o.manualReview && o.manualReview !== "whole" ? o.manualReview : null;
  let round = 0;
  let best: BestRound | null = null;
  let decision: QcDecision = "held";
  let errorReason: string | undefined;

  while (true) {
    let qcJob: Awaited<ReturnType<CrewRecorder["start"]>> | undefined;
    let outcome: Awaited<ReturnType<typeof qcRound>>;
    try {
      qcJob = await recorder.start("qc", ctx, round + 1);
      outcome = await qcRound({ file, seconds: o.seconds, cues: o.cues, context: o.context, round, policy, thresholds: o.thresholds, coldOpen: o.coldOpen, windows, previousVerdicts: verdicts, range, deps });
    } catch (e) {
      await qcJob?.fail(e);
      errorReason = e instanceof Error ? e.message : String(e);
      console.warn(`⚠ Vòng sửa QC lỗi khi chấm vòng ${round} (QC máy/AI) — dừng vòng sửa, giữ bản tốt nhất đã có: ${errorReason}`);
      decision = terminalDecisionOf(best?.decision);
      break;
    }
    verdicts = outcome.verdicts;
    decision = outcome.decision;
    await qcJob.done({ summary: `điểm ${outcome.score ?? "chưa chấm"} — ${decision}`, score: outcome.score ?? undefined });

    const previousBestFile = best?.file;
    if (isBetter(outcome, best)) {
      best = { file, score: outcome.score, byCriterion: outcome.byCriterion, aiCoverage: outcome.aiCoverage, issues: outcome.issues, machinePass: outcome.machinePass, machineProblems: outcome.machineProblems, decision };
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

    const lightThreshold = o.thresholds?.light ?? DEFAULT_QC_THRESHOLDS.light;
    const minorToo = (outcome.score ?? 0) < lightThreshold;
    const narrationIssues = outcome.issues.map((issue) => toNarrationIssue(issue, o.coldOpen));
    const byShot = issuesToShots(narrationIssues, o.shots, minorToo);
    const affectedIds = [...byShot.keys()];
    if (affectedIds.length === 0) {
      decision = "held"; // không định vị được shot nào để vá tiếp — dừng, KHÔNG để lộ "revise"/"light_fix" ra ngoài (đã hết cách sửa).
      break;
    }

    try {
      await redrawVisualMatchIssues(byShot, o.redraw);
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
      if (patched.failed) await filmEditorJob.returned(`Vá ${affectedIds.length} shot lỗi — AI không trả được bản sửa, giữ EDL cũ`);
      else await filmEditorJob.done({ summary: `Vá ${affectedIds.length} shot`, output: patched.edl });
      edl = patched.edl;
      file = await o.rerender(affectedIds, edl);
    } catch (e) {
      errorReason = e instanceof Error ? e.message : String(e);
      console.warn(`⚠ Vòng sửa QC lỗi khi vá/dựng lại ở vòng ${round} (redraw/patch/rerender) — dừng vòng sửa, giữ bản tốt nhất đã có: ${errorReason}`);
      decision = terminalDecisionOf(best?.decision);
      break;
    }
    range = fileRangeFor(affectedIds, o.shots, o.coldOpen);
    round++;
  }

  const kept = best ?? fallbackBestRound(o.file);
  return { file: kept.file, decision, score: kept.score, byCriterion: kept.byCriterion, aiCoverage: kept.aiCoverage, rounds: round, issues: kept.issues, machineProblems: kept.machineProblems, errorReason };
}
