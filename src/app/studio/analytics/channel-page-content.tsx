import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { ChannelCardsView } from "./channel-cards";
import type { ChannelConnection, ChannelPageModel, ReelRef } from "./channel-page-model";
import { VideoTable } from "./video-table";

/** Trang Xu hướng thị trường. */
const TRENDS_HREF = "/trends";

/** Chữ nút sang trang Xu hướng. */
const TRENDS_LABEL = "Xem xu hướng thị trường";

/** Câu dẫn dưới tiêu đề trang. */
const PAGE_LEAD = "Hai kênh đang chạy so với mốc bật kiếm tiền.";

/** Địa chỉ gốc của trang kênh YouTube. */
const YOUTUBE_CHANNEL_URL = "https://www.youtube.com/channel/";

/** Địa chỉ gốc của một Reel Facebook. */
const FACEBOOK_REEL_URL = "https://www.facebook.com/reel/";

/** Class dòng kênh trong dải kênh đã kết nối: xếp dọc có đường kẻ ở mobile, cùng hàng không kẻ ở desktop. */
const CONNECTION_ROW_CLASS = "flex min-h-11 flex-1 flex-wrap items-center justify-between gap-3 border-t border-border py-2 first:border-t-0 md:border-t-0";

/** Class liên kết phụ. */
const TEXT_LINK_CLASS = "inline-flex min-h-10 items-center whitespace-nowrap text-sm font-semibold text-gold hover:underline";

/** Thuộc tính nội dung trang Kênh. */
interface ChannelPageContentProps {
  /** Dữ liệu đã tính của trang. */
  model: ChannelPageModel;
  /** Lượt phát của Reel đang chọn; null khi chưa chọn Reel nào. */
  reelPlays: ReactNode;
  /** Id Reel đang chọn; null khi chưa chọn. */
  selectedReelId: string | null;
}

/**
 * Một kênh trong dải kênh đã kết nối: tên và một liên kết (mở kênh, hoặc kết nối lại khi cần).
 * @param props - kênh
 * @returns dòng kênh
 */
function ConnectionRow({ connection }: { connection: ChannelConnection }) {
  const channelUrl = `${YOUTUBE_CHANNEL_URL}${encodeURIComponent(connection.youtubeId ?? "")}`;
  const link = connection.needsConnection
    ? <a className={TEXT_LINK_CLASS} href={connection.connectHref}>Cần kết nối YouTube</a>
    : <a className={TEXT_LINK_CLASS} href={channelUrl}>Mở kênh</a>;

  return (
    <li className={CONNECTION_ROW_CLASS}>
      <span className="min-w-0 text-base font-medium">{connection.name}</span>
      {link}
    </li>
  );
}

/**
 * Dải kênh đã kết nối ở cuối trang.
 * @param props - các kênh
 * @returns dải kênh
 */
function ConnectedChannelsStrip({ connections }: { connections: ChannelConnection[] }) {
  return (
    <section aria-label="Kênh đã kết nối" className="rounded-[14px] border border-border bg-panel px-5 py-4">
      <h2 className="text-base font-bold">Kênh đã kết nối</h2>
      <ul className="mt-2 flex flex-col md:flex-row md:gap-10">
        {connections.map((connection) => <ConnectionRow key={`connection-${connection.key}`} connection={connection} />)}
      </ul>
    </section>
  );
}

/**
 * Facebook Reels của kênh lịch sử, kèm lượt phát của Reel đang chọn.
 * @param props - Reel, Reel đang chọn và phần lượt phát
 * @returns khối gập Reel
 */
function FacebookReels({ reels, selectedReelId, reelPlays }: { reels: ReelRef[]; selectedReelId: string | null; reelPlays: ReactNode }) {
  const isSelectedKnown = reels.some((reel) => reel.id === selectedReelId);

  return (
    <details open={isSelectedKnown} className="rounded-[14px] border border-border bg-panel px-5 py-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-base font-bold">Facebook Reels ({reels.length})</summary>
      <div className="space-y-1 pb-3 text-base">
        {reels.length === 0 ? <p className="text-muted">Chưa ghi nhận Reel của kênh lịch sử trong các tập đang thống kê.</p> : null}
        {reels.map((reel) => (
          <div key={`reel-${reel.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border py-2">
            <a className="min-w-0 flex-1 truncate hover:underline" href={`/videos/${reel.episodeId}`}>#{reel.episodeId} · {reel.title}</a>
            <a className={TEXT_LINK_CLASS} href={`${FACEBOOK_REEL_URL}${encodeURIComponent(reel.id)}`}>Mở Reel</a>
            <a className={TEXT_LINK_CLASS} href={`?reel=${encodeURIComponent(reel.id)}#reel-plays`}>Xem lượt phát</a>
          </div>
        ))}
        {isSelectedKnown ? reelPlays : null}
      </div>
    </details>
  );
}

/**
 * Nội dung trang Kênh từ tổng quát tới chi tiết: hai thẻ kênh, bảng video, dải kênh đã kết nối, Facebook Reels.
 * @param props - dữ liệu đã tính, Reel đang chọn và lượt phát của nó
 * @returns cả trang
 */
export function ChannelPageContent({ model, reelPlays, selectedReelId }: ChannelPageContentProps) {
  const trendsAction = <Link href={TRENDS_HREF} prefetch={false} className="btn-solid">{TRENDS_LABEL}</Link>;

  return (
    <>
      <PageHeader title="Kênh" action={trendsAction} />
      <p className="-mt-2 text-base text-muted">{PAGE_LEAD}</p>
      <ChannelCardsView cards={model.cards} />
      <VideoTable groups={model.groups} />
      <ConnectedChannelsStrip connections={model.connections} />
      <FacebookReels reels={model.reels} selectedReelId={selectedReelId} reelPlays={reelPlays} />
    </>
  );
}
