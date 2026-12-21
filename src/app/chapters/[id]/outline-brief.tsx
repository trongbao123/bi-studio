import { ChevronDown } from "lucide-react";
import type { OutlineFact } from "@/lib/story/chapter-acts";

/** Kích thước mũi tên gập mở. */
const CHEVRON_SIZE = 16;

/** Đầu vào khối dàn ý gập mở. */
interface OutlineBriefProps {
  /** Lời hứa của chương, null khi dàn ý không có. */
  promise: string | null;
  /** Các dòng "Nhãn: giá trị" còn lại. */
  facts: OutlineFact[];
  /** Mở sẵn. */
  open: boolean;
}

/**
 * Khối "Dàn ý chương": Lời hứa đứng đầu, rồi các dòng nhãn và giá trị.
 * @param props - Lời hứa, facts và cờ mở sẵn.
 * @returns Khối gập mở, hoặc ghi chú trống khi dàn ý không có gì.
 */
export function OutlineBrief({ promise, facts, open }: OutlineBriefProps) {
  const count = facts.length + (promise ? 1 : 0);
  if (count === 0) {
    return <p className="t2" style={{ color: "var(--muted)" }}>Chưa có dàn ý.</p>;
  }

  return (
    <details className="ch-brief" open={open}>
      <summary><span className="t1">Dàn ý chương</span><span className="t3" style={{ marginLeft: "auto" }}>{count} mục</span><ChevronDown size={CHEVRON_SIZE} aria-hidden="true" /></summary>
      <dl className="t2">
        {promise && <><dt>Lời hứa</dt><dd className="ch-promise">{promise}</dd></>}
        {facts.map((fact, row) => <div key={`fact-${row}`} style={{ display: "contents" }}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
      </dl>
    </details>
  );
}
