import { CHAPTER_ACT_STATE_LABELS, CHAPTER_ACT_STATE_TONES } from "@/lib/story/constants/chapter-page.constant";
import { ActJumpButton } from "./act-jump-button";
import { ChapterChip } from "./chapter-chip";
import { actStateClass, formatWords } from "./chapter-format";
import type { ActView } from "./chapter-view";

/** Đầu vào thẻ hồi. */
interface ChapterActCardsProps {
  /** Năm hồi, null khi truyện không có hồi. */
  acts: ActView[] | null;
  /** Nhịp của dàn ý khi truyện không có hồi. */
  beats: string[];
}

/**
 * Chế độ Thẻ của cột giữa: năm thẻ hồi (bấm để đọc hồi đó) hoặc một danh sách nhịp khi truyện không có hồi.
 * @param props - Năm hồi hoặc danh sách nhịp.
 * @returns Vùng thẻ.
 */
export function ChapterActCards({ acts, beats }: ChapterActCardsProps) {
  if (acts === null) {
    return (
      <div className="ch-wide">
        <div className="ch-sec-h"><h2 className="t1">Các nhịp của dàn ý</h2></div>
        {beats.length === 0 ? <p className="t2" style={{ color: "var(--muted)" }}>Chưa có nhịp trong dàn ý.</p> : <ul className="t2">{beats.map((beat, row) => <li key={`beat-${row}`}>{beat}</li>)}</ul>}
      </div>
    );
  }

  return (
    <div className="ch-wide">
      <div className="ch-sec-h"><h2 className="t1">Năm hồi</h2><span className="t3">Bấm một thẻ để đọc hồi đó</span></div>
      <div className="ch-cards">
        {acts.map((entry) => {
          return (
            <ActJumpButton key={`card-act-${entry.act}`} act={entry.act} className={`ch-card ${actStateClass(entry.state)}`} label={`Hồi ${entry.act}: ${entry.label}`}>
              <span className="head"><span className="t1">Hồi {entry.act}</span><span className="t3">{entry.share}% · ≈{formatWords(entry.target)} từ</span></span>
              {entry.label && <span className="t2" style={{ color: "var(--muted)" }}>{entry.label}</span>}
              {entry.beats.length > 0 ? <ul className="t2">{entry.beats.map((beat, row) => <li key={`beat-${entry.act}-${row}`}>{beat}</li>)}</ul> : <span className="t3">Chưa có nhịp</span>}
              <span className="ch-chips"><ChapterChip tone={CHAPTER_ACT_STATE_TONES[entry.state]} label={CHAPTER_ACT_STATE_LABELS[entry.state]} /></span>
            </ActJumpButton>
          );
        })}
      </div>
    </div>
  );
}
