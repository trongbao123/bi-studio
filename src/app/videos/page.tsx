import { connection } from "next/server";
import { Suspense } from "react";
import { LiveRefresh } from "@/components/live-refresh";
import type { FootballReview } from "@/lib/football/edition-review";
import { reviewScores } from "@/lib/home-queries";
import type { LiveStats } from "@/lib/live/types";
import { readVideoInsightsSnapshot, type VideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { readStatsSnapshot } from "@/lib/youtube-stats";
import { TAB_GROUPS } from "./constants/video-hub.constant";
import { HubTab } from "./enums/HubTab.enum";
import { boardColumns, HubBoard } from "./hub-board";
import { buildCalendar } from "./hub-calendar";
import { HubCalendarView } from "./hub-calendar-view";
import { VideoHub } from "./hub-client";
import { HubHeader, HubTabs } from "./hub-header";
import { HubListView } from "./hub-list";
import { buildHubList, countTabs, type HubItem, seriesFacets } from "./hub-model";
import { hubHref, type HubQuery, keyboardQuery, parseHubQuery } from "./hub-query";
import { describeRow, type HubRowModel, summaryText, syncedViews, youtubeIdOf } from "./hub-row";
import { HubSkeleton, PanelSkeleton } from "./hub-skeleton";
import { loadHub } from "./load-hub";
import { PanelSheet } from "./panel-sheet";
import { VideoPanel } from "./video-panel";
import { readFootballReviews } from "@/../pipeline/football-review";
import "./videos.css";

type SearchParams = PageProps<"/videos">["searchParams"];

/** Lời báo sau khi kết nối YouTube, theo `?youtube=`. */
const YOUTUBE_NOTICES: Record<string, { tone: string; text: string }> = {
  connected: { tone: "ok", text: "Đã kết nối kênh YouTube." },
  error: { tone: "bad", text: "Kết nối YouTube lỗi. Bấm kết nối lại." },
  "wrong-channel": {
    tone: "bad",
    text: "Chọn nhầm kênh ở màn Google (ví dụ kênh cá nhân mang tên mình thay vì kênh Chuyện Đời Lắng Đọng). Bấm kết nối lại và chọn đúng kênh trong danh sách tài khoản.",
  },
};

/**
 * Kết quả quay về từ /api/youtube/callback.
 * @param props - tham số địa chỉ
 * @returns lời báo, null khi không có
 */
async function YoutubeNotice({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const { youtube } = await searchParams;
  const key = Array.isArray(youtube) ? youtube[0] : youtube;
  const notice = YOUTUBE_NOTICES[key ?? ""];

  return notice ? <p role="status" className="vh-notice" data-tone={notice.tone}>{notice.text}</p> : null;
}

/** Đầu vào diễn giải các dòng đang hiện. */
interface RowsInput {
  shown: HubItem[];
  stats: LiveStats;
  insights: VideoInsightsSnapshot;
  reviews: ReadonlyMap<number, FootballReview>;
  now: Date;
}

/**
 * @param input - video đang hiện và số đã đồng bộ
 * @returns chữ và số của từng dòng theo mã video
 */
async function describeShown({ shown, stats, insights, reviews, now }: RowsInput): Promise<Map<number, HubRowModel>> {
  const ids = shown.map((item) => item.video.id);
  const scores = await reviewScores(ids);
  const toRow = (item: HubItem): [number, HubRowModel] => {
    const { id } = item.video;
    const youtubeId = youtubeIdOf(item.video);
    const doctor = scores.get(id)?.doctor ?? null;
    const insight = youtubeId ? insights[youtubeId] : undefined;
    const views = youtubeId ? syncedViews({ stats, youtubeId }) : undefined;
    const row = describeRow({ item, now, doctor, insight, views, review: reviews.get(id) });

    return [id, row];
  };
  const entries = shown.map(toRow);

  return new Map(entries);
}

/**
 * @param query - bộ lọc đang dùng
 * @param order - video đang hiện theo thứ tự
 * @returns video mở ở khung chi tiết: video trên địa chỉ, không có thì dòng đầu; dạng cột không mở khung
 */
function activeVideo(query: HubQuery, order: number[]): number | null {
  if (query.isBoard) {
    return null;
  }

  const [firstShown = null] = order;

  return query.open ?? firstShown;
}

/**
 * Khung danh sách kèm khung chi tiết bên phải.
 * @param props - bộ lọc đang dùng
 * @returns trang Video ở dạng danh sách hoặc dạng cột
 */
async function HubContent({ query: requested }: Readonly<{ query: HubQuery }>) {
  const [{ all, filtered }, stats, insights] = await Promise.all([loadHub(requested), readStatsSnapshot(), readVideoInsightsSnapshot()]);
  const now = new Date();
  const tabGroups = TAB_GROUPS[requested.tab];
  const opened = filtered.find((item) => item.video.id === requested.open);
  const isOpenFolded = requested.tab !== HubTab.Todo && opened?.isStopped === true && tabGroups.includes(opened.group);
  const query = { ...requested, isExpanded: requested.isExpanded || isOpenFolded };
  const canFold = !query.search && query.seriesId === null;
  const hubList = buildHubList({ items: filtered, tab: query.tab, page: query.page, isExpanded: query.isExpanded, canFold });
  const order = query.isBoard ? boardColumns({ items: filtered, query }).flatMap((column) => column.cards.map((item) => item.video.id)) : hubList.order;
  const active = activeVideo(query, order);
  const shown = query.isBoard ? [] : hubList.sections.flatMap((section) => section.items);
  const reviews = await readFootballReviews(order);
  const rerenderBlocked = [...reviews.keys()];
  const republishBlocked = rerenderBlocked.filter((id) => reviews.get(id)?.expired);
  const rows = await describeShown({ shown, stats, insights, reviews, now });
  const metadataPending = filtered.filter((item) => item.video.metadataPending).map((item) => item.video.id);
  const counts = countTabs(filtered);
  const closeHref = hubHref({ query, change: { page: hubList.page, isExpanded: query.isExpanded } });
  const filterQuery = keyboardQuery({ query, page: hubList.page });

  return (
    <VideoHub order={order} active={active} filterQuery={filterQuery} metadataPending={metadataPending} rerenderBlocked={rerenderBlocked} republishBlocked={republishBlocked}>
      <LiveRefresh initial={stats.metaAt} />
      <div className="vh-page" data-panel={active !== null}>
        <div className="vh-lead">
          <HubHeader query={query} summary={summaryText({ items: all, now })} series={seriesFacets(all)} counts={counts} />
          <HubCalendarView calendar={buildCalendar({ items: all, now })} query={query} />
          {query.isBoard ? <HubBoard items={filtered} query={query} /> : (
            <>
              <HubTabs query={query} counts={counts} />
              <HubListView list={hubList} items={filtered} rows={rows} query={query} active={active} />
            </>
          )}
        </div>
        {active !== null && (
          <PanelSheet open={query.open !== null} closeHref={closeHref}>
            <Suspense key={active} fallback={<PanelSkeleton />}>
              <VideoPanel id={active} />
            </Suspense>
          </PanelSheet>
        )}
      </div>
    </VideoHub>
  );
}

/**
 * @param props - tham số địa chỉ
 * @returns trang Video theo bộ lọc trên địa chỉ
 */
async function Hub({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  await connection();
  const query = parseHubQuery(await searchParams);

  return <HubContent query={query} />;
}

/**
 * Trang Video: lịch đăng, việc chờ chủ kênh, máy đang dựng, đã đăng.
 * @param props - tham số địa chỉ
 * @returns trang
 */
export default function VideosPage({ searchParams }: Readonly<PageProps<"/videos">>) {
  return (
    <>
      <Suspense fallback={null}><YoutubeNotice searchParams={searchParams} /></Suspense>
      <Suspense fallback={<HubSkeleton />}><Hub searchParams={searchParams} /></Suspense>
    </>
  );
}
