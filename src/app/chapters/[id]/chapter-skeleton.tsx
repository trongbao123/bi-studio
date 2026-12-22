import "./chapter.css";

/** Số bước của dải quy trình khung xương. */
const FLOW_STEPS = 9;

/** Số hồi của timeline khung xương. */
const TIMELINE_ACTS = 5;

/**
 * Khối xám nhấp nháy.
 * @param props - Kích thước CSS của khối.
 * @returns Khối khung xương.
 */
function Skel({ width, height }: { width: string; height: string }) {
  return <div className="ch-skel" aria-hidden="true" style={{ width, height }} />;
}

/**
 * Khung xương của trang chương: thanh trên, dải quy trình, ba cột và timeline, cùng bố cục với trang thật.
 * @returns Khung xương ba cột.
 */
export function ChapterSkeleton() {
  return (
    <div className="ch" aria-busy="true" aria-label="Đang tải chương">
      <header className="ch-bar"><Skel width="220px" height="20px" /><span className="ch-grow" /><Skel width="130px" height="36px" /></header>
      <nav className="ch-flow" aria-hidden="true">
        {Array.from({ length: FLOW_STEPS }, (_unused, index) => <span key={`flow-skel-${index}`} className="ch-step"><span className="ic" /><Skel width="70%" height="12px" /></span>)}
      </nav>
      <div className="ch-work">
        <aside className="ch-col ch-left"><div className="ch-pad" style={{ display: "grid", gap: 12 }}>{Array.from({ length: 6 }, (_unused, index) => <Skel key={`left-skel-${index}`} width="100%" height="40px" />)}</div></aside>
        <section className="ch-stage">
          <div className="ch-page"><Skel width="82%" height="30px" /><div style={{ height: 24 }} />{Array.from({ length: 6 }, (_unused, index) => <div key={`line-skel-${index}`} style={{ marginBottom: 14 }}><Skel width={`${96 - (index % 3) * 9}%`} height="16px" /></div>)}</div>
        </section>
        <aside className="ch-col ch-right"><div className="ch-pad" style={{ display: "grid", gap: 12 }}><Skel width="60%" height="34px" />{Array.from({ length: 4 }, (_unused, index) => <Skel key={`right-skel-${index}`} width="100%" height="10px" />)}</div></aside>
      </div>
      <section className="ch-timeline" aria-hidden="true">
        <div className="ch-tl-head"><Skel width="70%" height="18px" /></div>
        <div className="ch-tl-track">{Array.from({ length: TIMELINE_ACTS }, (_unused, index) => <div key={`tl-skel-${index}`} style={{ flex: 1 }}><Skel width="100%" height="64px" /></div>)}</div>
        <div className="ch-tl-legend" />
      </section>
    </div>
  );
}
