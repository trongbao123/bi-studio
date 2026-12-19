import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { readHistoryReelPlays } from "@/lib/facebook";
import { ChannelPageContent } from "./channel-page-content";
import { loadChannelPage } from "./channel-page-data";
import { ChannelPageError, ChannelPageSkeleton } from "./channel-page-states";
import { PublicationInsights } from "./publication-insights";

/** Tham số trên địa chỉ: video chi tiết, khoảng ngày và Reel đang chọn. */
type Query = Promise<{ video?: string | string[]; range?: string; reel?: string }>;

/** Tiêu đề trang. */
const PAGE_TITLE = "Kênh";

/**
 * Đọc lượt phát Reel từ Meta; lỗi thì ghi log và trả null để UI nói chưa đọc được.
 * @param id - id Reel
 * @returns lượt phát, hoặc null khi Meta không trả được
 */
async function readReelPlaysOrNull(id: string): Promise<number | null> {
  try {
    return await readHistoryReelPlays(id);
  } catch (error) {
    console.warn(`trang Kênh: không đọc được lượt phát Reel ${id}`, error);

    return null;
  }
}

/**
 * Lượt phát của một Reel Facebook; không đọc được thì nói rõ chưa đọc được.
 * @param props - id và tên Reel
 * @returns dòng lượt phát
 */
async function ReelPlays({ id, title }: { id: string; title: string }) {
  const plays = await readReelPlaysOrNull(id);
  const playsText = plays === null ? "Chưa đọc được lượt phát từ Meta" : `${plays.toLocaleString("vi-VN")} lượt phát trên Facebook`;

  return <p id="reel-plays" className="pt-2">{title} · {playsText}</p>;
}

/**
 * Phần thân trang: đọc dữ liệu đã lưu rồi hiện trang chi tiết bản đăng (`?video=`) hoặc trang Kênh.
 * @param props - tham số địa chỉ
 * @returns thân trang
 */
async function ChannelPageBody({ searchParams }: { searchParams?: Query }) {
  await connection();
  const [model, query] = await Promise.all([loadChannelPage(), searchParams]);
  if (!model) {
    return <><PageHeader title={PAGE_TITLE} /><ChannelPageError /></>;
  }

  const selected = model.publications.find((publication) => publication.id === query?.video);
  if (selected) {
    return (
      <>
        <PageHeader title="Chi tiết bản đăng" backHref="/studio/analytics" />
        <Suspense key={selected.id} fallback={<p role="status" className="glass rounded-2xl p-4 text-base text-muted">Đang tải báo cáo của bản đăng…</p>}>
          <PublicationInsights publication={selected} range={query?.range} />
        </Suspense>
      </>
    );
  }

  const selectedReel = model.reels.find((reel) => reel.id === query?.reel);
  const reelPlays = selectedReel ? <Suspense fallback={<p>Đang đọc số liệu Meta…</p>}><ReelPlays id={selectedReel.id} title={selectedReel.title} /></Suspense> : null;

  return <ChannelPageContent model={model} reelPlays={reelPlays} selectedReelId={selectedReel?.id ?? null} />;
}

/**
 * Trang Kênh: hai kênh lớn tới đâu so với mốc kiếm tiền, video nào kéo kênh lên/lùi, và việc nên làm tiếp.
 * @param props - tham số địa chỉ
 * @returns trang
 */
export default function StudioAnalyticsPage({ searchParams }: { searchParams?: Query } = {}) {
  return (
    <div className="page-wrap space-y-4">
      <Suspense fallback={<><PageHeader title={PAGE_TITLE} /><ChannelPageSkeleton /></>}>
        <ChannelPageBody searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
