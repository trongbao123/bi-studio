import { Suspense } from "react";
import { AlertsSection, AlertsSkeleton } from "./_home/alerts-view";
import { ChannelCardSkeleton, ChannelSection } from "./_home/channel-card";
import { HomeHeaderSection, HomeHeaderSkeleton } from "./_home/home-header";
import { KpiSection, KpiSkeleton } from "./_home/kpi-view";
import { RecentVideosSection, RecentVideosSkeleton } from "./_home/recent-videos-view";
import { RenderCardSkeleton, RenderSection } from "./_home/render-card";
import { ScheduleSection, ScheduleSkeleton } from "./_home/schedule-view";
import { TaskSection, TaskSkeleton } from "./_home/task-section";
import { WritingStoriesSection, WritingStoriesSkeleton } from "./_home/writing-stories-view";
import "./_home/home.css";

/** Tham số URL của trang. */
type HomePageProps = {
  /** Tham số tìm kiếm; `tuan` là số tuần lệch của lịch. */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Cột chính của trang Hôm nay: KPI, việc cần bạn, hàng đang dựng + hai kênh, rồi video gần đây + truyện đang viết.
 * @returns cột chính
 */
function TodayBoard() {
  return (
    <div className="ui-main">
      <Suspense fallback={<KpiSkeleton />}><KpiSection /></Suspense>
      <Suspense fallback={<TaskSkeleton />}><TaskSection /></Suspense>
      <div className="ui-rowb">
        <Suspense fallback={<RenderCardSkeleton />}><RenderSection /></Suspense>
        <Suspense fallback={<ChannelCardSkeleton />}><ChannelSection /></Suspense>
      </div>
      <div className="ui-rowc">
        <Suspense fallback={<RecentVideosSkeleton />}><RecentVideosSection /></Suspense>
        <Suspense fallback={<WritingStoriesSkeleton />}><WritingStoriesSection /></Suspense>
      </div>
    </div>
  );
}

/**
 * Cột phải: lịch đăng tuần và cảnh báo hệ thống.
 * @param props - tham số URL, lịch đọc `?tuan=`
 * @returns cột phải
 */
function SideRail({ searchParams }: HomePageProps) {
  return (
    <div className="ui-rail">
      <Suspense fallback={<ScheduleSkeleton />}><ScheduleSection searchParams={searchParams} /></Suspense>
      <Suspense fallback={<AlertsSkeleton />}><AlertsSection /></Suspense>
    </div>
  );
}

/**
 * Trang Hôm nay: header dính rồi lưới các khối; mỗi khối tải và báo lỗi độc lập.
 * @param props - tham số URL
 * @returns trang
 */
export default function HomePage({ searchParams }: HomePageProps) {
  return (
    <div className="ui-home">
      <header className="ui-head">
        <Suspense fallback={<HomeHeaderSkeleton />}><HomeHeaderSection /></Suspense>
      </header>
      <div className="ui-grid">
        <TodayBoard />
        <SideRail searchParams={searchParams} />
      </div>
    </div>
  );
}
