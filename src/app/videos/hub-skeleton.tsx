import { CALENDAR_DAYS } from "./constants/video-hub.constant";

/** Số dòng của khung chờ. */
const SKELETON_ROWS = 5;

/**
 * Khung chờ của khung chi tiết.
 * @returns ảnh, tiêu đề và khối chữ giả
 */
export function PanelSkeleton() {
  return (
    <div aria-busy="true" aria-label="Đang tải chi tiết video">
      <span className="vh-bone vh-bone-player" />
      <div className="vh-bone-body"><span className="vh-bone vh-bone-line" /><span className="vh-bone vh-bone-block" /></div>
    </div>
  );
}

/**
 * Khung chờ của cả trang, cùng bố cục để không nhảy khi dữ liệu về.
 * @returns đầu trang, lịch, danh sách và khung chi tiết giả
 */
export function HubSkeleton() {
  const days = Array.from({ length: CALENDAR_DAYS }, (_, index) => index);
  const rows = Array.from({ length: SKELETON_ROWS }, (_, index) => index);

  return (
    <div className="vhub" aria-busy="true" aria-label="Đang tải video">
      <div className="vh-page" data-panel="true">
        <div className="vh-lead">
          <header className="vh-head"><div className="vh-title"><h1 className="vh-disp">Video</h1><p>Đang tải danh sách…</p></div></header>
          <section className="vh-cal"><div className="vh-days">{days.map((day) => <div key={day} className="vh-day"><span className="vh-bone vh-bone-line" /></div>)}</div></section>
          <div className="vh-sec vh-bone-list">
            {rows.map((row) => (
              <div key={row} className="vh-bone-row">
                <span className="vh-bone vh-bone-thumb" />
                <span className="vh-bone-text"><span className="vh-bone vh-bone-line" /><span className="vh-bone vh-bone-short" /></span>
              </div>
            ))}
          </div>
        </div>
        <aside className="vh-panel" data-open="false"><PanelSkeleton /></aside>
      </div>
    </div>
  );
}
