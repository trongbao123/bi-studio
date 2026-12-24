import Link from "next/link";
import type { SourceLine } from "@/lib/studio/monitor/build-source-lines";

/**
 * Mỗi nguồn AI một dòng: dùng được không, bao giờ có lại.
 * @param props - các dòng
 * @returns khối nguồn AI
 */
export function SourcesView({ lines }: Readonly<{ lines: SourceLine[] }>) {
  return (
    <section className="mon-sec" aria-label="Nguồn AI khác">
      <div className="mon-sech"><h2 className="mon-disp">Nguồn AI khác</h2></div>
      <ul className="mon-src">
        {lines.map((line) => (
          <li key={line.id}>
            <b>{line.name}</b>
            <span className="mon-tag" data-tone={line.isUsable ? "ok" : "warn"}>{line.state}</span>
            <small>{line.hint}</small>
          </li>
        ))}
      </ul>
      <div className="mon-srcfoot"><Link href="/usage">Xem đủ hạn mức</Link><Link href="/studio/ai">Xem AI làm việc gì</Link></div>
    </section>
  );
}
