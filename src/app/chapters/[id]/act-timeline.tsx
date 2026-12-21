import type { CSSProperties } from "react";
import { CHAPTER_ACT_STATE_ARIA, TIMELINE_MAX_BEATS } from "@/lib/story/constants/chapter-page.constant";
import { LIFE_ACT_SHARES } from "@/lib/story/life-direction";
import { ActJumpButton } from "./act-jump-button";
import { actStateClass, formatWords, wordPercent } from "./chapter-format";
import type { ActView } from "./chapter-view";

/** Chú giải màu của timeline. */
const LEGEND: { color: string; label: string }[] = [
  { color: "var(--jade)", label: "Đã viết" },
  { color: "var(--run)", label: "Đang viết" },
  { color: "var(--ch-note)", label: "Doctor yếu nhất" },
  { color: "var(--ch-line-strong)", label: "Chưa viết" },
];

/** Đầu vào timeline. */
interface ActTimelineProps {
  /** Năm hồi kèm số từ, trạng thái, nhịp. */
  acts: ActView[];
  /** Số từ đã viết của cả chương. */
  totalWords: number;
  /** Số từ mục tiêu cả chương. */
  targetWords: number;
}

/**
 * Timeline 5 hồi theo tỷ lệ độ dài: mỗi khối rộng theo LIFE_ACT_SHARES, bấm để đọc hồi đó.
 * @param props - Các hồi, tổng số từ và mục tiêu.
 * @returns Vùng timeline dưới ba cột.
 */
export function ActTimeline({ acts, totalWords, targetWords }: ActTimelineProps) {
  const shares = LIFE_ACT_SHARES.join(" · ");
  const totalLine = `${formatWords(totalWords)} / ≈ ${formatWords(targetWords)} từ`;

  const timeline = (
    <section className="ch-timeline" aria-label="Năm hồi của chương">
      <div className="ch-tl-head">
        <h2 className="t1" style={{ margin: 0 }}>Năm hồi theo tỷ lệ</h2>
        <span className="t3">{shares}</span>
        <span className="t2">{totalLine}</span>
      </div>
      <div className="ch-tl-track">
        {acts.map((entry) => {
          const written = `${formatWords(entry.written)} / ${formatWords(entry.target)}`;
          const writtenLine = `${formatWords(entry.written)} / ≈${formatWords(entry.target)}`;
          const label = `Hồi ${entry.act}, ${entry.share}%, ${CHAPTER_ACT_STATE_ARIA[entry.state]}`;
          const percent = wordPercent(entry.written, entry.target);
          const stateClass = actStateClass(entry.state);

          const block = (
            <ActJumpButton key={`timeline-act-${entry.act}`} act={entry.act} label={label} title={`${written} từ`} className={`ch-tl-act ${stateClass}`} style={{ flex: `${entry.share} 1 0` }}>
              <span className="h"><span>Hồi {entry.act}</span><span>{entry.share}%</span></span>
              {entry.beats.slice(0, TIMELINE_MAX_BEATS).map((beat, row) => <span key={`beat-${entry.act}-${row}`} className="beat">{beat}</span>)}
              <span className="t3">{writtenLine}</span>
              <span className={`ch-wbar ${stateClass}`} style={{ gridColumn: "auto", marginTop: 0 }}><i style={{ width: `${percent}%` }} /></span>
            </ActJumpButton>
          );

          return block;
        })}
      </div>
      <div className="ch-tl-legend">
        {LEGEND.map((item) => <span key={item.label} className="ch-lg" style={{ "--c": item.color } as CSSProperties}><i />{item.label}</span>)}
      </div>
    </section>
  );

  return timeline;
}
