import type { ScoreView as ScoreModel } from "@/lib/home/score";

/** Chữ khi chưa chấm điểm. */
const UNSCORED_TEXT = "Chưa chấm";

/**
 * Điểm kèm verdict: "66 Doctor · Chưa đạt"; chưa chấm thì chữ mờ.
 * @param props - điểm; null khi chưa chấm
 * @returns điểm đã gắn màu
 */
export function ScoreView({ score }: { score: ScoreModel | null }) {
  if (!score) {
    return <span className="ui-unscored" title="Chưa có điểm ở bước này">{UNSCORED_TEXT}</span>;
  }

  return (
    <span className="ui-score" data-tone={score.tone}>
      <b>{score.value}</b>
      <span>{score.label} · {score.verdict}</span>
    </span>
  );
}
