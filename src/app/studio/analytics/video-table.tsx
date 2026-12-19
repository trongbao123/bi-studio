"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { VIDEO_HIGHLIGHT_LABELS } from "./constants/channel-page.constant";
import { filterVideoGroups, type VideoGroup, type VideoRowModel } from "./channel-page-view";

/** Định dạng số kiểu Việt Nam. */
const LOCALE = "vi-VN";

/** Chữ khi video chưa có số giữ chân phút 2. */
const NO_FIGURE_TEXT = "Chưa có số";

/** Chữ khi video chưa có lượt xem. */
const NO_VIEWS_TEXT = "—";

/** Cột của dòng video ở màn rộng: tên, lượt xem, giữ chân, ngày đăng, nút. */
const ROW_COLUMNS_CLASS = "sm:grid-cols-[minmax(0,1fr)_6rem_11rem_6.5rem_7.5rem]";

/** Class chung của nút chọn kênh. */
const CHIP_BASE_CLASS = "inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold";

/** Nút chọn kênh đang chọn. */
const CHIP_SELECTED_CLASS = "bg-[var(--btn,#6a45f5)] text-white";

/** Nút chọn kênh chưa chọn. */
const CHIP_IDLE_CLASS = "text-muted hover:text-foreground";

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

  const percentText = `${Math.round(row.min2)}%`;

  return (
    <span>
      <span className="tabular font-semibold">{percentText}</span>
      {row.min2Gap ? <span className="block text-sm text-muted">{row.min2Gap}</span> : null}
    </span>
  );
}

/**
 * Một dòng video: tên kèm nhãn và nhận định, lượt xem, giữ chân phút 2, ngày đăng và đúng một nút Xem video.
 * @param props - dòng video
 * @returns dòng trong danh sách
 */
function VideoRow({ row }: { row: VideoRowModel }) {
  const highlightLabel = row.highlight ? VIDEO_HIGHLIGHT_LABELS[row.highlight] : null;

  return (
    <li className={`grid gap-x-4 gap-y-2 border-t border-border px-5 py-4 sm:items-center ${ROW_COLUMNS_CLASS}`}>
      <div className="min-w-0">
        <p className="line-clamp-2 text-base font-semibold leading-snug">{row.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          {highlightLabel ? <span className="rounded-lg bg-panel-2 px-2.5 py-0.5 font-semibold">{highlightLabel}</span> : null}
          {row.isShort ? <span className="rounded-lg bg-panel-2 px-2.5 py-0.5 font-semibold">Video ngắn</span> : null}
        </div>
        {row.insight ? <p className="mt-1 text-sm text-muted">{row.insight}</p> : null}
      </div>
      <p className="tabular flex justify-between text-sm sm:block sm:text-right"><span className="text-muted sm:hidden">Lượt xem</span>{formatViews(row.views)}</p>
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
  if (group.totalCount === 0) {
    return (
      <section aria-label={group.name}>
        <h3 className="px-5 pb-2 pt-4 text-base font-bold">{group.name}</h3>
        <EmptyGroupNote key={`empty-${group.channel}`} group={group} />
      </section>
    );
  }

  return (
    <section aria-label={group.name}>
      <h3 className="px-5 pb-2 pt-4 text-base font-bold">{group.name} <span className="text-sm font-medium text-muted">{group.totalCount} bản đăng</span></h3>
      <ul>
        {group.rows.map((row) => <VideoRow key={`row-${row.id}`} row={row} />)}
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
      <span>Còn xem tới phút 2</span>
      <span>Đăng</span>
      <span />
    </div>
  );
}

/** Thuộc tính thanh công cụ lọc. */
interface ToolbarProps {
  /** Các nhóm, để hiện nút theo kênh kèm số video. */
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
      {label} ({count})
    </button>
  );
}

/**
 * Thanh công cụ trên bảng: chọn kênh và công tắc hiện video ngắn.
 * @param props - nhóm, lựa chọn hiện tại và hành động đổi
 * @returns thanh công cụ
 */
function Toolbar({ groups, channel, withShorts, onChannelChange, onShortsChange }: ToolbarProps) {
  const totalCount = groups.reduce((sum, group) => sum + group.totalCount, 0);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
      <div role="group" aria-label="Lọc theo kênh" className="flex flex-wrap gap-1 rounded-xl border border-border p-1">
        <ChannelChip label="Cả hai kênh" count={totalCount} isSelected={channel === null} onSelect={() => onChannelChange(null)} />
        {groups.map((group) => (
          <ChannelChip key={`chip-${group.channel}`} label={group.name} count={group.totalCount} isSelected={channel === group.channel} onSelect={() => onChannelChange(group.channel)} />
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

  return (
    <section aria-label="Video đã đăng" className="overflow-hidden rounded-[14px] border border-border bg-panel">
      <Toolbar groups={groups} channel={channel} withShorts={withShorts} onChannelChange={setChannel} onShortsChange={setWithShorts} />
      <ColumnHeader />
      {filtered.isEmpty ? <p className="px-5 py-6 text-base text-muted">Chưa có video nào khớp. Đổi kênh hoặc bật hiện video ngắn.</p> : null}
      {filtered.isEmpty ? null : filtered.groups.map((group) => <VideoGroupSection key={`group-${group.channel}`} group={group} />)}
    </section>
  );
}
