import { BOOK_ACT_WORDS, BOOK_OUTLINE_KICKER } from "@/lib/story/constants/chapter-page.constant";
import type { OutlineFact, ParagraphActStart } from "@/lib/story/chapter-acts";

/** Đầu vào chữ của sách. */
interface BookTextProps {
  /** Các đoạn của chương. */
  paragraphs: string[];
  /** Khoảng đoạn văn của đoạn dàn trang đang dựng: [from, to). */
  range: { from: number; to: number };
  /** Có dựng trang đầu và trang dàn ý (chỉ đoạn dàn trang đầu tiên). */
  withFront: boolean;
  /** Tiêu đề chương. */
  title: string;
  /** Tên truyện. */
  seriesTitle: string;
  /** Số chương. */
  chapterNumber: number;
  /** Lời hứa, null khi không có. */
  promise: string | null;
  /** Các dòng dàn ý ngoài Lời hứa. */
  facts: OutlineFact[];
  /** Đoạn mở đầu từng hồi. */
  actStarts: ParagraphActStart[];
  /** Nhãn hồi theo số hồi. */
  names: Record<number, string>;
  /** AI đang viết: con trỏ ở cuối. */
  writing: boolean;
  /** Lượt viết dừng giữa chừng: ghi chú ở cuối. */
  stopped: boolean;
}

/**
 * Chữ bên trong các cột của sách: trang đầu, trang dàn ý, rồi các đoạn với trang mở đầu mỗi hồi.
 * @param props - Đoạn văn, tiêu đề, ranh giới hồi và trạng thái viết.
 * @returns Nội dung cột chữ.
 */
export function BookText({ paragraphs, range, withFront, title, seriesTitle, chapterNumber, promise, facts, actStarts, names, writing, stopped }: BookTextProps) {
  const startEntries = actStarts.map((start): [number, number] => [start.paragraphIndex, start.act]);
  const actByParagraph = new Map(startEntries);

  const text = (
    <>
      {withFront && <section className="title-pg">
        <div className="kicker">{seriesTitle} · Chương {chapterNumber}</div>
        <h1>{title}</h1>
        <div className="orn" />
        {promise && <p className="promise">{promise}</p>}
      </section>}
      {withFront && facts.length > 0 && (
        <section className="title-pg outline-pg">
          <div className="kicker">{BOOK_OUTLINE_KICKER}</div>
          <div className="orn" />
          <dl>{facts.map((fact, row) => <div key={`fact-${row}`} style={{ display: "contents" }}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
        </section>
      )}
      {paragraphs.slice(range.from, range.to).map((text, offset) => {
        const position = range.from + offset;
        const act = actByParagraph.get(position);
        const isLast = position === paragraphs.length - 1;

        if (text.trim() === "") {
          return null;
        }

        const caret = writing && isLast;

        return (
          <div key={`para-${position}`} style={{ display: "contents" }}>
            {act !== undefined && (
              <section className="hoi" data-act={act}>
                <div className="no">HỒI {BOOK_ACT_WORDS[act - 1]}</div>
                <div className="tn">{names[act]}</div>
                <div className="orn" />
              </section>
            )}
            <p className={act === undefined ? undefined : "first drop"}>{text}{caret && <span className="ch-caret" aria-hidden="true" />}</p>
          </div>
        );
      })}
      {stopped && range.to >= paragraphs.length && <p className="tl" style={{ color: "var(--ink2)", textAlign: "center", marginTop: "1em" }}>Viết dừng ở đây. Phần còn lại chưa có.</p>}
    </>
  );

  return text;
}
