import { Check } from "lucide-react";
import { ScoreTone } from "@/lib/home/enums/ScoreTone.enum";
import type { ScoreView as ScoreModel } from "@/lib/home/score";
import { CARD_ICON_SIZE } from "./constants/home-view.constant";

/** Chữ khi chưa chấm điểm. */
const UNSCORED_TEXT = "Chưa chấm";

/** Dữ liệu điểm của một dòng. */
interface ScoreViewProps {
  /** Điểm; null khi chưa chấm. */
  score: ScoreModel | null;
  /** Hiện tên loại điểm trước chữ verdict; tắt khi tên loại đã nằm ở nhãn cột. */
  isLabelShown?: boolean;
}

/**
 * Điểm kèm verdict bằng chữ: "66 Doctor · Chưa đạt", đạt có dấu tích; chưa chấm thì chữ mờ.
 * @param props - điểm và cờ hiện tên loại điểm
 * @returns điểm đã gắn màu
 */
export function ScoreView({ score, isLabelShown = true }: ScoreViewProps) {
  if (!score) {
    return <span className="ui-unscored" title="Chưa có điểm ở bước này">{UNSCORED_TEXT}</span>;
  }

  const verdictText = isLabelShown ? `${score.label} · ${score.verdict}` : score.verdict;

  return (
    <span className="ui-score" data-tone={score.tone}>
      <b>{score.value}</b>
      <span>{score.tone === ScoreTone.Ok && <Check size={CARD_ICON_SIZE} aria-hidden="true" />}{verdictText}</span>
    </span>
  );
}
