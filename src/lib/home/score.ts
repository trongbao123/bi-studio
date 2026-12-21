import { CRITIC_PASS_SCORE } from "@/lib/story/editor";
import { LIFE_DOCTOR_BLOCK_SCORE, LIFE_DOCTOR_PASS_SCORE } from "@/lib/story/life-doctor";
import { LIFE_CHANNEL_KEY, QC_PASS_AT, QC_REVIEW_AT } from "./constants/home.constant";
import { ScoreKind } from "./enums/ScoreKind.enum";
import { ScoreTone } from "./enums/ScoreTone.enum";

/** Điểm kèm nhãn để hiện ở dòng việc. */
export interface ScoreView {
  /** Tên loại điểm. */
  label: string;
  /** Điểm làm tròn. */
  value: number;
  /** Màu verdict. */
  tone: ScoreTone;
  /** Chữ verdict. */
  verdict: string;
}

/** Nhãn từng loại điểm. */
const KIND_LABELS: Record<ScoreKind, string> = {
  [ScoreKind.Doctor]: "Doctor",
  [ScoreKind.Outline]: "Dàn ý",
  [ScoreKind.Qc]: "QC",
};

/** Chữ verdict theo màu. */
const VERDICT_TEXT: Record<ScoreTone, string> = {
  [ScoreTone.Ok]: "Đạt",
  [ScoreTone.Warn]: "Cần xem",
  [ScoreTone.Bad]: "Chưa đạt",
};

/**
 * Màu theo ba mức đạt / cần xem / chưa đạt.
 * @param score - điểm
 * @param passAt - từ mức này là đạt
 * @param reviewAt - từ mức này tới dưới mức đạt là cần xem
 * @returns màu
 */
function threeLevelTone(score: number, passAt: number, reviewAt: number): ScoreTone {
  if (score >= passAt) {
    return ScoreTone.Ok;
  }

  if (score >= reviewAt) {
    return ScoreTone.Warn;
  }

  return ScoreTone.Bad;
}

/**
 * Màu điểm Doctor: chuyện đời ba mức, kênh khác hai mức.
 * @param score - điểm
 * @param channel - khoá kênh
 * @returns màu
 */
function doctorTone(score: number, channel: string): ScoreTone {
  if (channel === LIFE_CHANNEL_KEY) {
    return threeLevelTone(score, LIFE_DOCTOR_PASS_SCORE, LIFE_DOCTOR_BLOCK_SCORE);
  }

  if (score >= CRITIC_PASS_SCORE) {
    return ScoreTone.Ok;
  }

  return ScoreTone.Bad;
}

/**
 * Điểm và verdict của một dòng việc.
 * @param kind - Doctor hay QC
 * @param channel - khoá kênh, quyết định ngưỡng Doctor
 * @param score - điểm; null khi chưa chấm
 * @returns điểm đã gắn verdict; null khi chưa chấm
 */
export function describeScore(kind: ScoreKind, channel: string, score: number | null): ScoreView | null {
  if (score === null) {
    return null;
  }

  const isQc = kind === ScoreKind.Qc;
  const tone = isQc ? threeLevelTone(score, QC_PASS_AT, QC_REVIEW_AT) : doctorTone(score, channel);

  return { label: KIND_LABELS[kind], value: Math.round(score), tone, verdict: VERDICT_TEXT[tone] };
}
