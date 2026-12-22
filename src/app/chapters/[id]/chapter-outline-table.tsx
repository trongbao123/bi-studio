import { CHAPTER_ACT_STATE_LABELS, CHAPTER_ACT_STATE_TONES } from "@/lib/story/constants/chapter-page.constant";
import { ChapterActState } from "@/lib/story/enums/ChapterActState.enum";
import { ChapterChip } from "./chapter-chip";
import { formatWords } from "./chapter-format";
import type { ActView } from "./chapter-view";

/** Số cột bảng mà nhãn Tổng trải qua, để số tổng nằm dưới cột Số từ. */
const TOTAL_LABEL_SPAN = 3;

/** Đầu vào bảng dàn ý. */
interface ChapterOutlineTableProps {
  /** Năm hồi, null khi truyện không có hồi. */
  acts: ActView[] | null;
  /** Nhịp của dàn ý khi truyện không có hồi. */
  beats: string[];
  /** Tổng số từ đã viết. */
  totalWords: number;
}

/**
 * Chế độ Dàn ý của cột giữa: bảng mỗi hồi một hàng (nhịp, trạng thái, số từ) và dòng tổng; không có hồi thì bảng một cột nhịp.
 * @param props - Các hồi hoặc nhịp, tổng số từ.
 * @returns Bảng dàn ý.
 */
export function ChapterOutlineTable({ acts, beats, totalWords }: ChapterOutlineTableProps) {
  if (acts === null) {
    return (
      <div className="ch-wide">
        <table className="ch-otable t2">
          <thead><tr><th scope="col">Nhịp</th></tr></thead>
          <tbody>{beats.length === 0 ? <tr><td className="t3">Chưa có nhịp</td></tr> : beats.map((beat, row) => <tr key={`beat-${row}`}><td>{beat}</td></tr>)}</tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="ch-wide">
      <table className="ch-otable t2">
        <thead>
          <tr>
            <th scope="col" style={{ width: 84 }}>Hồi</th><th scope="col">Tóm tắt các nhịp</th><th scope="col" style={{ width: 116 }}>Trạng thái</th><th scope="col" className="num" style={{ width: 110 }}>Số từ</th>
          </tr>
        </thead>
        <tbody>
          {acts.map((entry) => (
            <tr key={`outline-act-${entry.act}`}>
              <td><b>Hồi {entry.act}</b><div className="t3">{entry.share}%</div></td>
              <td>{entry.label}<div className="t3" style={{ marginTop: 2 }}>{entry.beats.length > 0 ? entry.beats.join(" · ") : "Chưa có nhịp"}</div></td>
              <td><ChapterChip tone={CHAPTER_ACT_STATE_TONES[entry.state]} label={CHAPTER_ACT_STATE_LABELS[entry.state]} /></td>
              <td className="num">{entry.state === ChapterActState.Pending ? "–" : formatWords(entry.written)}<div className="t3">/ {formatWords(entry.target)}</div></td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={TOTAL_LABEL_SPAN} className="t3">Tổng</td><td className="num t1">{formatWords(totalWords)}</td></tr></tfoot>
      </table>
    </div>
  );
}
