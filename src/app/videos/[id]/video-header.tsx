import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { channelName } from "@/lib/channel-filter";
import type { VideoPanelData } from "@/lib/studio";
import { formatDuration } from "@/app/videos/video-row";
import { videoTitle } from "@/components/studio-cards";
import { formatPublishSlot } from "./video-detail";

/** Đích nút quay về danh sách Truyện. */
const STORIES_HREF = "/stories";

/** Giây trong một giờ. */
const SECONDS_PER_HOUR = 3600;

/** Số chữ số của phút khi ghi sau giờ. */
const MINUTE_DIGITS = 2;

/** Giây trong một phút. */
const SECONDS_PER_MINUTE = 60;

/**
 * Độ dài video đọc được: "1 giờ 31", "45 phút".
 * @param seconds - thời lượng
 * @returns chữ, null khi chưa có
 */
function spokenDuration(seconds: number | null): string | null {
  if (!seconds || seconds <= 0) {
    return null;
  }

  const hours = Math.floor(seconds / SECONDS_PER_HOUR);
  const restSeconds = seconds % SECONDS_PER_HOUR;
  const minutes = Math.floor(restSeconds / SECONDS_PER_MINUTE);
  if (hours === 0) {
    return `${minutes} phút`;
  }

  const paddedMinutes = String(minutes).padStart(MINUTE_DIGITS, "0");

  return `${hours} giờ ${paddedMinutes}`;
}

/** Props của đầu trang. */
interface VideoHeaderProps {
  /** Thẻ video. */
  card: VideoPanelData["card"];
  /** Bây giờ. */
  now: Date;
}

/**
 * Đầu trang một video: nút về Truyện có viền, đường dẫn, tên chương, dòng phụ.
 * @param props - thẻ video
 * @returns đầu trang
 */
export function VideoHeader({ card, now }: VideoHeaderProps) {
  const channel = channelName(card.channel);
  const length = spokenDuration(card.durationSec) ?? formatDuration(card.durationSec);
  const slot = card.publishAt ? `hẹn đăng ${formatPublishSlot(new Date(card.publishAt), now)}` : null;
  const facts = [channel, length ? `dài ${length}` : null, `mã video #${card.id}`, card.youtubeVideoId ? null : slot].filter(Boolean);

  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        <Link href={STORIES_HREF} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border-strong,rgba(148,163,255,.24))] bg-[var(--panel,#12141f)] px-4 text-base font-semibold hover:bg-white/5">
          <ArrowLeft className="size-4" aria-hidden="true" /> Về Truyện
        </Link>
        <nav aria-label="Đường dẫn" className="text-sm text-[#a9a8bd]">
          <Link href={STORIES_HREF} className="hover:text-[#eceaf6]">Truyện</Link> / {channel} / Chương {card.chapterNo}
        </nav>
      </div>
      <h1 className="text-[26px] font-bold leading-tight">{videoTitle(card)}</h1>
      <p className="text-sm text-[#a9a8bd]">{facts.join(" · ")}</p>
    </header>
  );
}
