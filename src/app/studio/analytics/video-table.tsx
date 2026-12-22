"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { VIDEO_HIGHLIGHT_LABELS } from "./constants/channel-page.constant";
import { TONE_COLOR } from "@/lib/studio/constants/metric-tone.constant";
import { ctrTone, percentText, retentionTone } from "@/lib/studio/metric-tone";
import { Min2GapTone } from "./enums/Min2GapTone.enum";
import { VideoHighlight } from "./enums/VideoHighlight.enum";
import { filterVideoGroups, type VideoGroup, type VideoRowModel } from "./channel-page-view";

/** Làm tròn CTR một chữ số thập phân như chữ hiển thị. */
const CTR_ROUND_SCALE = 10;

/** Định dạng số kiểu Việt Nam. */
const LOCALE = "vi-VN";

/** Chữ khi video chưa có số giữ chân phút 2. */
const NO_FIGURE_TEXT = "Chưa có số";

/** Chữ khi video chưa có lượt xem. */
const NO_VIEWS_TEXT = "—";

/** Cột của dòng video ở màn rộng: tên, lượt xem, giữ chân, ngày đăng, nút. */
const ROW_COLUMNS_CLASS = "sm:grid-cols-[minmax(0,1fr)_6rem_7rem_11rem_6.5rem_7.5rem]";

/** Class chung của nút chọn kênh. */
const CHIP_BASE_CLASS = "inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold";

/** Nút chọn kênh đang chọn. */
const CHIP_SELECTED_CLASS = "bg-btn text-white";

/** Nút chọn kênh chưa chọn. */
const CHIP_IDLE_CLASS = "text-muted hover:text-foreground";

/** Viền trái của dòng video kéo kênh lên/lùi, như mockup. */
const HIGHLIGHT_ROW_CLASSES: Record<VideoHighlight, string> = {
  [VideoHighlight.Best]: "border-l-4 border-l-jade",
  [VideoHighlight.Worst]: "border-l-4 border-l-gold",
};

/** Nhãn màu ngữ nghĩa của video kéo kênh lên (xanh) / lùi (vàng). */
const HIGHLIGHT_TAG_CLASSES: Record<VideoHighlight, string> = {
  [VideoHighlight.Best]: "bg-ok-bg text-jade",
  [VideoHighlight.Worst]: "bg-warn-bg text-gold",
};

/** Màu câu so giữ chân với mức chung: cao hơn xanh, thấp hơn vàng, ngang thì xám. */
const GAP_TONE_CLASSES: Record<Min2GapTone, string> = {
  [Min2GapTone.Higher]: "text-jade",
  [Min2GapTone.Lower]: "text-gold",
  [Min2GapTone.Same]: "text-muted",
};

/** Chữ khi kênh chỉ có video ngắn mà công tắc đang tắt. */
const ONLY_SHORTS_TEXT = "Kênh này chỉ có video ngắn — bật Hiện cả video ngắn (Short) để xem.";

/** Chiều rộng tối thiểu (%) của thanh lượt xem để video ít xem vẫn thấy thanh. */
const MIN_VIEWS_BAR_PERCENT = 2;

/** Thang phần trăm của thanh lượt xem. */
const PERCENT_SCALE = 100;

/** Nút phụ (không phải hành động chính của dòng). */
const SECONDARY_LINK_CLASS = "inline-flex min-h-10 items-center rounded-lg border border-border px-4 text-sm font-semibold hover:bg-panel-2";

/**
 * Số nguyên theo định dạng vi-VN.
 * @param value - số cần hiện
 * @returns chữ hiển thị
 */
function formatCount(value: number): string {
  return value.toLocaleString(LOCALE);
}

/**
 * Lượt xem của một dòng, hoặc gạch ngang khi chưa có số.
 * @param views - lượt xem
 * @returns chữ hiển thị
 */
function formatViews(views: number | null): string {
  return views === null ? NO_VIEWS_TEXT : formatCount(views);
}

/**
 * Ô giữ chân phút 2: số phần trăm và câu so với mức chung; thiếu số thì nói chưa có số, không so sánh.
 * @param props - dòng video
 * @returns ô giữ chân
 */
function Min2Cell({ row }: { row: VideoRowModel }) {
  if (row.min2 === null) {
    return <span className="text-muted">{NO_FIGURE_TEXT}</span>;
  }

  const roundedMin2 = Math.round(row.min2);
  const min2Text = `${roundedMin2}%`;
  const min2Color = TONE_COLOR[retentionTone(roundedMin2)];
  const gapClass = row.min2GapTone ? GAP_TONE_CLASSES[row.min2GapTone] : "text-muted";

  return (
    <span>
      <span className="tabular font-semibold" style={{ color: min2Color }}>{min2Text}</span>
      {row.min2Gap ? <span className={`block text-sm ${gapClass}`}>{row.min2Gap}</span> : null}
    </span>
  );
}

/**
 * Ô CTR: số phần trăm tô màu theo ngưỡng chủ kênh chốt; thiếu số thì dấu gạch.
 * @param props - dòng video
 * @returns ô CTR
 */
function CtrCell({ row }: { row: VideoRowModel }) {
  const roundedCtr = row.ctr === null ? null : Math.round(row.ctr * CTR_ROUND_SCALE) / CTR_ROUND_SCALE;
  const toneKey = ctrTone(roundedCtr);
  const ctrColor = TONE_COLOR[toneKey];
  const ctrText = percentText(row.ctr);

  return <span data-ctr={row.ctr === null ? "none" : "value"} className="tabular font-semibold" style={{ color: ctrColor }}>{ctrText}</span>;
}

/**
 * Thanh nhỏ dưới số lượt xem, dài theo tỉ lệ với video nhiều lượt xem nhất của nhóm.
 * @param props - lượt xem của dòng và lượt xem lớn nhất của nhóm
 * @returns thanh, hoặc không gì khi chưa có số
 */
function ViewsBar({ views, maxViews }: { views: number | null; maxViews: number }) {
  if (views === null || maxViews === 0) {
    return null;
  }

  const sharePercent = (views / maxViews) * PERCENT_SCALE;
  const widthPercent = Math.max(MIN_VIEWS_BAR_PERCENT, sharePercent);

  return (
    <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded bg-panel-2 sm:ml-auto">
      <i className="block h-full bg-accent-2" style={{ width: `${widthPercent}%` }} />
    </span>
  );
}

/**
 * Một dòng video: tên kèm nhãn và nhận định, lượt xem, giữ chân phút 2, ngày đăng và đúng một nút Xem video.
 * @param props - dòng video và lượt xem lớn nhất của nhóm
 * @returns dòng trong danh sách
 */
function VideoRow({ row, maxViews }: { row: VideoRowModel; maxViews: number }) {
  const highlightLabel = row.highlight ? VIDEO_HIGHLIGHT_LABELS[row.highlight] : null;
  const highlightTagClass = row.highlight ? HIGHLIGHT_TAG_CLASSES[row.highlight] : "";
  const highlightRowClass = row.highlight ? HIGHLIGHT_ROW_CLASSES[row.highlight] : "";

  return (
    <li className={`grid gap-x-4 gap-y-2 border-t border-border px-5 py-4 sm:items-center ${highlightRowClass} ${ROW_COLUMNS_CLASS}`}>
      <div className="min-w-0">
        <p className="line-clamp-2 text-base font-semibold leading-snug">{row.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          {highlightLabel ? <span className={`rounded-lg px-2.5 py-0.5 font-semibold ${highlightTagClass}`}>{highlightLabel}</span> : null}
          {row.isShort ? <span className="rounded-lg bg-panel-2 px-2.5 py-0.5 font-semibold">Video ngắn</span> : null}
        </div>
        {row.insight ? <p className="mt-1 text-sm text-muted">{row.insight}</p> : null}
      </div>
      <div className="tabular text-sm sm:text-right">
        <p className="flex justify-between sm:block"><span className="text-muted sm:hidden">Lượt xem</span>{formatViews(row.views)}</p>
        <ViewsBar views={row.views} maxViews={maxViews} />
      </div>
      <p className="flex justify-between gap-3 text-sm sm:block"><span className="text-muted sm:hidden">CTR 28 ngày</span><CtrCell row={row} /></p>
      <div className="flex justify-between gap-3 text-sm sm:block"><span className="text-muted sm:hidden">Giữ chân</span><Min2Cell row={row} /></div>
      <p className="tabular flex justify-between text-sm sm:block"><span className="text-muted sm:hidden">Đăng</span>{row.publishedLabel}</p>
      <Link href={`/videos/${row.episodeId}`} prefetch={false} className="btn-solid w-full">Xem video</Link>
    </li>
  );
}

/**
 * Nhóm của kênh chưa có video: một câu giải thích và nút phụ tới các video đang chờ duyệt.
 * @param props - nhóm kênh
 * @returns hộp giải thích
 */
function EmptyGroupNote({ group }: { group: VideoGroup }) {
  return (
    <div className="border-t border-border px-5 py-4">
      <p className="text-base">Kênh này chưa có video nào được đăng.</p>
      <Link href={group.pendingHref} prefetch={false} className={`${SECONDARY_LINK_CLASS} mt-3`}>Xem video đang chờ duyệt</Link>
    </div>
  );
}

/**
 * Một nhóm theo kênh: tiêu đề nhóm một lần rồi các dòng video.
 * @param props - nhóm kênh
 * @returns nhóm video
 */
function VideoGroupSection({ group }: { group: VideoGroup }) {
  const shownCount = group.rows.length;
  const maxViews = Math.max(0, ...group.rows.map((row) => row.views ?? 0));
  const countText = `${shownCount} bản đăng`;

  if (group.totalCount === 0) {
    return (
      <section aria-label={group.name}>
        <h3 className="px-5 pb-2 pt-4 text-base font-bold">{group.name}</h3>
        <EmptyGroupNote key={`empty-${group.channel}`} group={group} />
      </section>
    );
  }

  if (shownCount === 0) {
    return (
      <section aria-label={group.name}>
        <h3 className="px-5 pb-2 pt-4 text-base font-bold">{group.name}</h3>
        <p className="border-t border-border px-5 py-4 text-base text-muted">{ONLY_SHORTS_TEXT}</p>
      </section>
    );
  }

  return (
    <section aria-label={group.name}>
      <h3 className="px-5 pb-2 pt-4 text-base font-bold">{group.name} <span className="text-sm font-medium text-muted">{countText}</span></h3>
      <ul>
        {group.rows.map((row) => <VideoRow key={`row-${row.id}`} row={row} maxViews={maxViews} />)}
      </ul>
    </section>
  );
}

/**
 * Hàng tiêu đề cột, chỉ hiện ở màn rộng và chỉ một lần cho cả bảng.
 * @returns tiêu đề cột
 */
function ColumnHeader() {
  return (
    <div aria-hidden="true" className={`hidden gap-x-4 border-b border-border px-5 py-2 text-sm font-semibold text-muted sm:grid ${ROW_COLUMNS_CLASS}`}>
      <span>Video</span>
      <span className="text-right">Lượt xem</span>
      <span>CTR 28 ngày</span>
      <span>Còn xem tới phút 2</span>
      <span>Đăng</span>
      <span />
    </div>
  );
}

/** Thuộc tính thanh công cụ lọc. */
interface ToolbarProps {
  /** Các nhóm đã lọc theo công tắc Short (mọi kênh), để hiện nút theo kênh kèm số dòng đang hiện. */
  groups: VideoGroup[];
  /** Kênh đang chọn; null = cả hai. */
  channel: string | null;
  /** Công tắc hiện video ngắn. */
  withShorts: boolean;
  /** Đổi kênh đang chọn. */
  onChannelChange: (channel: string | null) => void;
  /** Đổi công tắc video ngắn. */
  onShortsChange: (withShorts: boolean) => void;
}

/**
 * Nút chọn một kênh (hoặc cả hai) kèm số video.
 * @param props - nhãn, số video, đang chọn và hành động chọn
 * @returns nút chọn
 */
function ChannelChip(props: { label: string; count: number; isSelected: boolean; onSelect: () => void }) {
  const { label, count, isSelected, onSelect } = props;
  const chipClass = isSelected ? CHIP_SELECTED_CLASS : CHIP_IDLE_CLASS;

  return (
    <button type="button" aria-pressed={isSelected} onClick={onSelect} className={`${CHIP_BASE_CLASS} ${chipClass}`}>
      {`${label} (${count})`}
    </button>
  );
}

/**
 * Thanh công cụ trên bảng: chọn kênh và công tắc hiện video ngắn.
 * @param props - nhóm, lựa chọn hiện tại và hành động đổi
 * @returns thanh công cụ
 */
function Toolbar({ groups, channel, withShorts, onChannelChange, onShortsChange }: ToolbarProps) {
  const totalCount = groups.reduce((sum, group) => sum + group.rows.length, 0);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
      <div role="group" aria-label="Lọc theo kênh" className="flex flex-wrap gap-1 rounded-xl border border-border p-1">
        <ChannelChip label="Cả hai kênh" count={totalCount} isSelected={channel === null} onSelect={() => onChannelChange(null)} />
        {groups.map((group) => (
          <ChannelChip key={`chip-${group.channel}`} label={group.name} count={group.rows.length} isSelected={channel === group.channel} onSelect={() => onChannelChange(group.channel)} />
        ))}
      </div>
      <button type="button" role="switch" aria-checked={withShorts} onClick={() => onShortsChange(!withShorts)} className={`${CHIP_BASE_CLASS} border border-border ${withShorts ? CHIP_SELECTED_CLASS : CHIP_IDLE_CLASS}`}>
        Hiện cả video ngắn (Short)
      </button>
    </div>
  );
}

/**
 * Bảng video đã đăng, nhóm theo kênh, xếp lượt xem giảm dần; lọc kênh và công tắc Short là trạng thái tạm của trang.
 * @param props - các nhóm đã dựng ở server
 * @returns bảng video
 */
export function VideoTable({ groups }: { groups: VideoGroup[] }) {
  const [channel, setChannel] = useState<string | null>(null);
  const [withShorts, setWithShorts] = useState(false);
  const filtered = useMemo(() => filterVideoGroups({ groups, channel, withShorts }), [groups, channel, withShorts]);
  const shownByChannel = useMemo(() => filterVideoGroups({ groups, channel: null, withShorts }).groups, [groups, withShorts]);

  return (
    <section aria-label="Video đã đăng" className="overflow-hidden rounded-[14px] border border-border bg-panel">
      <h2 className="px-5 pt-4 text-lg font-bold">Video đã đăng, nhiều lượt xem nhất ở trên</h2>
      <Toolbar groups={shownByChannel} channel={channel} withShorts={withShorts} onChannelChange={setChannel} onShortsChange={setWithShorts} />
      <ColumnHeader />
      {filtered.isEmpty ? <p className="px-5 py-6 text-base text-muted">Chưa có video nào khớp. Đổi kênh hoặc bật hiện video ngắn.</p> : null}
      {filtered.isEmpty ? null : filtered.groups.map((group) => <VideoGroupSection key={`group-${group.channel}`} group={group} />)}
    </section>
  );
}
