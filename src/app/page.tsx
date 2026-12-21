import { Suspense } from "react";
import { HomeHeaderSection, HomeHeaderSkeleton } from "./_home/home-header";
import { KpiSection, KpiSkeleton } from "./_home/kpi-view";
import { TaskSection, TaskSkeleton } from "./_home/task-section";
import "./_home/home.css";

/**
 * Cột chính của trang Hôm nay: hàng KPI và khối việc cần bạn, mỗi khối tải và báo lỗi độc lập.
 * @returns cột chính
 */
function TodayBoard() {
  return (
    <div className="ui-main">
      <Suspense fallback={<KpiSkeleton />}><KpiSection /></Suspense>
      <Suspense fallback={<TaskSkeleton />}><TaskSection /></Suspense>
    </div>
  );
}

/**
 * Trang Hôm nay: header dính rồi lưới các khối.
 * @returns trang
 */
export default function HomePage() {
  return (
    <div className="ui-home">
      <header className="ui-head">
        <Suspense fallback={<HomeHeaderSkeleton />}><HomeHeaderSection /></Suspense>
      </header>
      <div className="ui-grid">
        <TodayBoard />
      </div>
    </div>
  );
}
