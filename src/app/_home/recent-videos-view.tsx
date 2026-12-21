import { ArrowRight, Film, Plus } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Bone } from "@/components/skeletons";
import { CTR_GOOD_AT, CTR_LOW_BELOW, RETENTION_GOOD_AT, RETENTION_LOW_BELOW } from "@/lib/home/constants/home.constant";
import { formatPercentOneDecimal } from "@/lib/home/format";
import type { RecentVideoRow } from "@/lib/home/recent-videos";
import { CardFrame, EmptyBody, ErrorBody } from "./card-states";
import { HEAD_ICON_SIZE, ICON_SIZE, NEW_STORY_PATH, VIDEO_SKELETON_ROWS, VIDEOS_PATH } from "./constants/home-view.constant";
import { SectionStatus } from "./enums/SectionStatus.enum";
import { loadHomeScope } from "./home-reads";
import { loadRecentVideos } from "./load-channels";
import { settleSection } from "./section";

/** Nhãn thẻ video gần đây. */
const VIDEOS_ARIA_LABEL = "Video gần đây";

/** Dữ liệu bảng video gần đây. */
export interface RecentVideosViewProps {
  /** Các dòng, mới nhất trước. */
  rows: RecentVideoRow[];
  /** Kênh đang lọc; null = cả hai. */
  channelFilter: string | null;
}

/**
 * Chân bảng: giải thích ngưỡng xanh/vàng bằng đúng số của constant.
 * @returns dòng chú thích
 */
function ThresholdLegend() {
  const ctrGood = formatPercentOneDecimal(CTR_GOOD_AT);
  const ctrLow = formatPercentOneDecimal(CTR_LOW_BELOW);

  return (
    <div className="ui-foot">
      <span><b className="ui-metric" data-tone="good">Xanh</b> CTR từ {ctrGood}, P2 (giữ chân phút 2) từ {RETENTION_GOOD_AT}%</span>
      <span><b className="ui-metric" data-tone="low">Vàng</b> CTR dưới {ctrLow}, P2 dưới {RETENTION_LOW_BELOW}%</span>
    </div>
  );
}

/**
 * Bảng sáu video dài gần nhất: thumbnail, tiêu đề, kênh · ngày, lượt xem, CTR, P2 và trạng thái; dưới 1024px chỉ còn hai cột.
 * @param props - các dòng và kênh đang lọc
 * @returns thẻ bảng video
 */
export function RecentVideosView({ rows, channelFilter }: RecentVideosViewProps) {
  const action = <Link href={VIDEOS_PATH} className="ui-seeall">Xem hết<ArrowRight size={ICON_SIZE} aria-hidden="true" /></Link>;
  if (rows.length === 0) {
    const scopeText = channelFilter ? " ở kênh này" : "";

    return (
      <CardFrame label={VIDEOS_ARIA_LABEL} title={VIDEOS_ARIA_LABEL} icon={<Film size={HEAD_ICON_SIZE} />} action={action}>
        <EmptyBody title={`Chưa có video${scopeText}`} hint="Video đăng xong sẽ hiện kèm lượt xem và CTR sau 48 giờ.">
          <Link href={NEW_STORY_PATH} className="ui-cta"><Plus size={ICON_SIZE} aria-hidden="true" />Viết truyện mới</Link>
        </EmptyBody>
      </CardFrame>
    );
  }

  return (
    <CardFrame label={VIDEOS_ARIA_LABEL} title={VIDEOS_ARIA_LABEL} icon={<Film size={HEAD_ICON_SIZE} />} action={action} className="ui-videos">
      <table className="ui-vt">
        <thead>
          <tr>
            <th>Video</th>
            <th className="ui-col-metric ui-num">Lượt xem</th>
            <th className="ui-col-metric ui-num">CTR</th>
            <th className="ui-col-metric ui-num">P2</th>
            <th>Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>
                <Link href={row.href} className="ui-vi">
                  {row.coverUrl
                    // eslint-disable-next-line @next/next/no-img-element -- ảnh bìa lấy qua /api/videos, đã có Cache-Control immutable
                    ? <img className="ui-thumb" src={row.coverUrl} alt="" loading="lazy" decoding="async" />
                    : <span className="ui-thumb" data-tile="a" aria-hidden="true">{row.thumbText}</span>}
                  <span className="ui-vi-text">
                    <b className="ui-clamp1">{row.title}</b>
                    <span className="ui-sub"><i className="ui-cdot" data-ch={row.channel} aria-hidden="true" /><span>{row.channelName} · {row.dateText}</span></span>
                  </span>
                </Link>
              </td>
              <td className="ui-col-metric ui-num">{row.viewsText}</td>
              <td className="ui-col-metric ui-num"><b className="ui-metric" data-tone={row.ctrTone}>{row.ctrText}</b></td>
              <td className="ui-col-metric ui-num"><b className="ui-metric" data-tone={row.min2Tone}>{row.min2Text}</b></td>
              <td><span className="ui-chip" data-tone={row.isPublished ? "ok" : "run"}><i aria-hidden="true" />{row.statusText}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      <ThresholdLegend />
    </CardFrame>
  );
}

/**
 * Thẻ video gần đây khi không đọc được danh sách.
 * @returns thẻ lỗi
 */
export function RecentVideosError() {
  return (
    <CardFrame label={VIDEOS_ARIA_LABEL} title={VIDEOS_ARIA_LABEL} icon={<Film size={HEAD_ICON_SIZE} />} role="alert">
      <ErrorBody title="Chưa tải được danh sách video" hint="Các khối khác vẫn dùng được." />
    </CardFrame>
  );
}

/**
 * Khung xương bảng video.
 * @returns khung xương
 */
export function RecentVideosSkeleton() {
  const rows = Array.from({ length: VIDEO_SKELETON_ROWS }, (_, index) => index);

  return (
    <CardFrame label={VIDEOS_ARIA_LABEL} title={VIDEOS_ARIA_LABEL} icon={<Film size={HEAD_ICON_SIZE} />} isBusy>
      <div className="ui-skrows">{rows.map((row) => <Bone key={`video-skeleton-${row}`} className="h-12 w-full rounded-lg" />)}</div>
    </CardFrame>
  );
}

/**
 * Bảng video gần đây; lỗi đọc chỉ làm thẻ này hiện trạng thái lỗi.
 * @returns thẻ bảng video
 */
export async function RecentVideosSection() {
  await connection();
  const section = await settleSection("video gần đây", () => loadRecentVideos(new Date()));
  if (section.status === SectionStatus.Failed) {
    return <RecentVideosError />;
  }

  const scope = await loadHomeScope();

  return <RecentVideosView rows={section.data.rows} channelFilter={scope.channel} />;
}
