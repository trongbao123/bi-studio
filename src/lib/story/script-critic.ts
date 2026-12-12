// Vòng chấm → sửa CẢ kịch bản (Critic cho lịch sử, Script Doctor cho chuyện đời), tách khỏi service.ts để file đó
// dưới ngưỡng dòng. Mọi ngưỡng/số lượt do nơi gọi chọn theo thể loại; hành vi lịch sử giữ nguyên từng chữ.
import type { OpeningGateState } from "@/db/schema";
import { QuotaExhaustedError } from "@/lib/ai/gemini";
import type { ChannelId } from "@/lib/crew/channel-style";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import type { CrewJobCtx, CrewRecorder } from "../../../pipeline/crew";
import { CRITIC_PASS_SCORE, editScript, MAX_CRITIC_ROUNDS, type Ai, type ScriptCritiqueFn } from "./editor";
import { runLifeDoctorRounds } from "./life-doctor-rounds";
import { LIFE_SCRIPT_RULES } from "./life";
import { lifeBibleText, type LifeStoryBible } from "./life-bible";
import { critiqueLifeScript, LIFE_DOCTOR_PASS_SCORE, LIFE_DOCTOR_ROUNDS } from "./life-doctor";

/** Tên người chấm trong lý do/cảnh báo và danh từ đếm lượt ("vòng sửa" của Critic, "lượt chấm" của Script Doctor). */
export type ScriptReviewer = { name: string; roundNoun: string };

export const CRITIC_REVIEWER: ScriptReviewer = { name: "Critic", roundNoun: "vòng sửa" };
export const DOCTOR_REVIEWER: ScriptReviewer = { name: "Script Doctor", roundNoun: "lượt chấm" };

/** Đầu vào vòng chấm → sửa cho CẢ kịch bản, chạy ở lượt chốt trong `writeChapterStep`. */
export type ScriptCriticRoundInput = {
  ai: Ai;
  recorder: CrewRecorder;
  ctx: CrewJobCtx;
  channel: ChannelId;
  rules: readonly string[];
  content: string;
  storyBibleText?: string;
  /** Chỉ lịch sử: hồ sơ tư liệu để soát lại sự thật đoạn Script Editor vừa sửa. */
  dossierText?: string;
  /** Từ điểm này trở lên là đạt, dừng ngay. */
  passScore: number;
  /** Dưới điểm này khi hết lượt là chặn (blocked); từ đây tới dưới `passScore` thì cho qua kèm cảnh báo. Bằng `passScore` = không có vùng cho qua. */
  blockScore: number;
  /** Số lượt chấm tối đa (mỗi lượt chấm rồi sửa đoạn bị chê; bản sửa của lượt trước được chấm lại ở lượt sau). */
  rounds: number;
  reviewer: ScriptReviewer;
  /** Người chấm thay Critic mặc định (chuyện đời: Script Doctor). */
  critique?: ScriptCritiqueFn;
};

/** Kết quả vòng chấm: kịch bản sau sửa, cổng (null = qua) và cảnh báo khi cho qua dù chưa tới `passScore`. */
export type ScriptCriticOutcome = { text: string; gate: OpeningGateState | null; warning: string | null };

type RoundVerdictInput = Pick<ScriptCriticRoundInput, "passScore" | "blockScore" | "rounds" | "reviewer"> & { score: number; round: number; changed: boolean };

type RoundVerdict = { settled: false } | { settled: true; gate: OpeningGateState | null; warning: string | null };

/**
 * Quyết định sau một lượt chấm theo điểm: đạt `passScore` thì qua; còn dưới mà còn lượt và văn bản vừa đổi thì chấm
 * lại; hết lượt hoặc Script Editor không đổi chữ thì chốt — giữ bản dưới ngưỡng chờ chủ kênh duyệt.
 */
export function resolveRoundVerdict(o: RoundVerdictInput): RoundVerdict {
  if (o.score >= o.passScore) return { settled: true, gate: null, warning: null };
  if (o.changed && o.round < o.rounds) return { settled: false };
  return { settled: true, gate: { status: "blocked", reason: `${o.reviewer.name} chấm ${o.score}/100 (dưới ${o.blockScore}) sau ${o.round} ${o.reviewer.roundNoun}` }, warning: null };
}

/**
 * Chạy `editScript` (người chấm chấm cả kịch bản → Script Editor sửa đúng đoạn bị chê) tối đa `rounds` lượt
 * (LIFE-OPENING-GATE AC-4): điểm còn dưới `passScore` thì chấm lại trên bản ĐÃ SỬA; đạt thì dừng ngay. Hết quota giữa
 * vòng (`editScript` ném lại, review round 1 #4) → "pending" (lượt sau chấm lại, KHÔNG được coi là "blocked" vĩnh viễn).
 * Người chấm lỗi AI khác (không có điểm để so ngưỡng) → dừng ngay và "blocked". Script Editor không sửa được gì khi
 * điểm còn thấp → dừng (lặp tiếp chỉ tốn một lượt chấm vô ích). Ghi 2 dòng `crew_jobs` mỗi vòng (`critic`: điểm + model;
 * `script-editor`: tóm tắt sửa/giữ nguyên).
 */
export async function runScriptCriticRounds(o: ScriptCriticRoundInput): Promise<ScriptCriticOutcome> {
  if (o.channel === "chuyen-doi") return runLifeDoctorRounds(o);
  const overrides = await loadCrewOverrides().catch((e) => {
    console.warn("⚠ Không đọc được crew_overrides, dùng mặc định sổ nhân sự:", e instanceof Error ? e.message : e);
    return {};
  });
  let text = o.content;
  for (let round = 1; round <= o.rounds; round++) {
    const before = text;
    const criticJob = await o.recorder.start("critic", o.ctx);
    const scriptEditorJob = await o.recorder.start("script-editor", o.ctx);
    let edited: Awaited<ReturnType<typeof editScript>>;
    try {
      edited = await editScript(o.ai, {
        text: before,
        channel: o.channel,
        rules: o.rules,
        critic: crewRoutes("critic", overrides),
        scriptEditor: crewRoutes("script-editor", overrides),
        dossierText: o.dossierText,
        critique: o.critique,
      });
    } catch (e) {
      if (!(e instanceof QuotaExhaustedError)) throw e;
      await criticJob.fail(e);
      await scriptEditorJob.fail(e);
      return { text: before, gate: { status: "pending", reason: null }, warning: null };
    }
    if (edited.critique) await criticJob.done({ summary: `Vòng ${round}: điểm ${edited.critique.score}, ${edited.critique.issues.length} góp ý`, score: edited.critique.score, model: edited.criticModel, output: edited.critique });
    else await criticJob.fail(new Error(edited.warning ?? `${o.reviewer.name} lỗi, không chấm được`));
    if (edited.warning) await scriptEditorJob.returned(edited.warning);
    else await scriptEditorJob.done({ summary: edited.text === before ? "Không góp ý, giữ nguyên kịch bản" : `Đã sửa đoạn theo góp ý ${o.reviewer.name}`, model: edited.scriptEditorModel });
    text = edited.text;
    const score = edited.critique?.score;
    if (score == null) return { text, gate: edited.warning ? { status: "blocked", reason: edited.warning } : null, warning: null };
    const verdict = resolveRoundVerdict({ ...o, score, round, changed: text !== before });
    if (verdict.settled) return { text, gate: verdict.gate, warning: verdict.warning };
  }
  return { text, gate: null, warning: null };
}

/** Phần cấu hình vòng chấm phụ thuộc thể loại — nơi gọi trải vào `runScriptCriticRounds`. */
export type ScriptCriticSettings = Pick<ScriptCriticRoundInput, "rules" | "passScore" | "blockScore" | "rounds" | "reviewer" | "dossierText" | "critique" | "storyBibleText">;

/** Đầu vào `historyCriticSettings`: luật chấm và hồ sơ tư liệu của đề tài. */
export type HistoryCriticInput = { rules: readonly string[]; dossierText: string };

/** Lịch sử: Critic chung, ngưỡng 75 không có vùng cho qua, tối đa MAX_CRITIC_ROUNDS vòng, soát lại sự thật đoạn vừa sửa bằng hồ sơ tư liệu. */
export function historyCriticSettings(o: HistoryCriticInput): ScriptCriticSettings {
  return { rules: o.rules, dossierText: o.dossierText, passScore: CRITIC_PASS_SCORE, blockScore: CRITIC_PASS_SCORE, rounds: MAX_CRITIC_ROUNDS, reviewer: CRITIC_REVIEWER };
}

/** Chuyện đời: Script Doctor (đối chiếu `bible` nếu có, bắt kết lặp với `previousClosings`), qua từ LIFE_DOCTOR_PASS_SCORE, dưới ngưỡng thì chờ duyệt, tối đa LIFE_DOCTOR_ROUNDS lượt chấm. */
export function lifeDoctorSettings(bible: LifeStoryBible | null, previousClosings: readonly string[] = []): ScriptCriticSettings {
  const bibleText = bible ? lifeBibleText(bible) : undefined;
  return {
    rules: LIFE_SCRIPT_RULES,
    storyBibleText: bibleText,
    passScore: LIFE_DOCTOR_PASS_SCORE,
    blockScore: LIFE_DOCTOR_PASS_SCORE,
    rounds: LIFE_DOCTOR_ROUNDS,
    reviewer: DOCTOR_REVIEWER,
    critique: (ai, doctorInput) => critiqueLifeScript(ai, { ...doctorInput, bibleText, previousClosings }),
  };
}
