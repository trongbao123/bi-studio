import { MonitorHead } from "./monitor-head";

const ROWS = [0, 1, 2];

function Bones() {
  return <div className="mon-bones">{ROWS.map((row) => <span key={row} className="mon-bone" />)}</div>;
}

/**
 * @returns khung chờ của khối nguồn AI
 */
export function SourcesSkeleton() {
  return (
    <section className="mon-sec" aria-busy="true" aria-label="Đang đọc nguồn AI">
      <div className="mon-sech"><h2 className="mon-disp">Nguồn AI khác</h2></div>
      <Bones />
    </section>
  );
}

/**
 * Khung chờ của cả trang: không ghi số 0 khi chưa đọc xong.
 * @returns khung chờ
 */
export function MonitorSkeleton() {
  return (
    <div className="mon" aria-busy="true">
      <MonitorHead stamp="Đang đọc…" />
      <section className="mon-verdict" data-tone="unknown"><div><h2 className="mon-disp">Đang xem máy chạy thế nào…</h2></div></section>
      <div className="mon-cols">
        <div className="mon-stack"><section className="mon-sec"><Bones /></section><section className="mon-sec"><Bones /></section></div>
        <div className="mon-stack"><section className="mon-sec"><Bones /></section></div>
      </div>
    </div>
  );
}
