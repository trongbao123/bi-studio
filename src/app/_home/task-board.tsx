"use client";

import { ArrowRight, Clock, Plus, X } from "lucide-react";
import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { setViewChannelAction } from "@/app/actions";
import { ALL_CHANNELS_VALUE } from "@/components/shell/constants/shell.constant";
import { MAX_VISIBLE_TASKS } from "@/lib/home/constants/home.constant";
import { StateTone } from "@/lib/home/enums/StateTone.enum";
import { TaskTab } from "@/lib/home/enums/TaskTab.enum";
import type { TaskRowModel } from "@/lib/home/task-row-model";
import { BADGE_ICON_SIZE, CARD_ICON_SIZE, DEADLINE_COLUMN_LABEL, FILTER_ICON_SIZE, HOME_HREF, ICON_SIZE, NEW_STORY_PATH, PROGRESS_LABEL, RELOAD_LABEL, STAGE_ICONS, STORIES_HREF, TASKS_ARIA_LABEL, SCORE_COLUMN_LABEL, TILE_KEYS, WAITED_COLUMN_LABEL } from "./constants/home-view.constant";
import type { HomeTasks } from "./load-tasks";
import { CoverImage } from "./cover-image";
import { ScoreView } from "./score-view";
import { StepBar } from "./step-bar";

/** Chữ nút ở dòng máy tự làm, không có nút. */
const MACHINE_TEXT = "Máy đang làm";

/** Chữ cột Thời hạn khi chưa hẹn giờ. */
const UNDATED_TEXT = "Chưa hẹn giờ";

/**
 * Cột nhãn nhỏ phía trên, giá trị phía dưới ở chân thẻ.
 * @param props - nhãn, giá trị và cờ trễ
 * @returns một cột
 */
function KeyValue({ label, isLate = false, children }: { label: string; isLate?: boolean; children: ReactNode }) {
  return (
    <div className="ui-cell">
      <span className="ui-ck">{label}</span>
      <span className="ui-cv" data-late={isLate}>{children}</span>
    </div>
  );
}

/**
 * Cột Thời hạn: quá hẹn có đồng hồ và màu lỗi, chưa có hạn thì nói chưa hẹn.
 * @param props - hạn của dòng
 * @returns cột thời hạn
 */
function DeadlineColumn({ deadline }: { deadline: TaskRowModel["deadline"] }) {
  const text = deadline.text || UNDATED_TEXT;

  return (
    <KeyValue label={DEADLINE_COLUMN_LABEL} isLate={deadline.isOverdue}>
      {deadline.isOverdue && <Clock size={CARD_ICON_SIZE} aria-hidden="true" />}{text}
    </KeyValue>
  );
}

/**
 * Một dòng việc: thumbnail, tiêu đề, kênh · bước · lý do, thanh bước, điểm, hạn và đúng một nút chính.
 * @param props - dòng việc
 * @returns dòng việc
 */
function TaskRow({ row }: { row: TaskRowModel }) {
  const Icon = STAGE_ICONS[row.stageIcon];
  const tile = TILE_KEYS[row.tileIndex % TILE_KEYS.length];

  return (
    <li className="ui-task" data-urgent={row.isUrgent} data-old={row.age.isOld}>
      <div className="ui-tw">
        <CoverImage src={row.coverUrl} text={row.thumbText} tile={tile} />
        <span className="ui-tbadge" data-tone={row.chipTone} title={row.stageLabel}><Icon size={BADGE_ICON_SIZE} aria-hidden="true" /></span>
      </div>
      <div className="ui-tmain">
        <p className="ui-title">{row.age.isNew && <i className="ui-unread" title="Mới" />}{row.title}</p>
        <p className="ui-sub"><i className="ui-cdot" data-ch={row.channel} aria-hidden="true" /><span>{row.channelName} · {row.stageLabel} · {row.reason}</span></p>
        <StepBar steps={row.steps} progress={row.stepProgress} statusLabel={row.chipLabel} tone={row.chipTone} />
      </div>
      <div className="ui-foot-row">
        <div className="ui-meta">
          <KeyValue label={`${SCORE_COLUMN_LABEL} ${row.score?.label ?? ""}`.trim()}><ScoreView score={row.score} isLabelShown={false} /></KeyValue>
          <DeadlineColumn deadline={row.deadline} />
          <KeyValue label={WAITED_COLUMN_LABEL}>{row.age.text}</KeyValue>
        </div>
        {row.action ? (
          <Link href={row.action.href} className="ui-act">{row.action.label}<ArrowRight size={ICON_SIZE} aria-hidden="true" /></Link>
        ) : (
          <span className="ui-act-none">{MACHINE_TEXT}</span>
        )}
      </div>
    </li>
  );
}

/**
 * Chip lọc kênh với nút × bỏ lọc.
 * @param props - tên kênh đang lọc
 * @returns chip lọc
 */
function ChannelFilterChip({ name }: { name: string }) {
  const [isPending, startTransition] = useTransition();

  return (
    <span className="ui-fchip" data-pending={isPending}>
      <span className="ui-fchip-key">Kênh</span>
      <span>{name}</span>
      <button type="button" aria-label="Bỏ lọc kênh" onClick={() => startTransition(() => setViewChannelAction(ALL_CHANNELS_VALUE))}><X size={FILTER_ICON_SIZE} aria-hidden="true" /></button>
    </span>
  );
}

/**
 * Trạng thái hết việc của tab đang xem.
 * @param props - có phải hết việc ở cả bốn tab không
 * @returns khối trống
 */
function EmptyTasks({ isAllEmpty }: { isAllEmpty: boolean }) {
  const title = isAllEmpty ? "Không có việc nào cần bạn" : "Không có việc nào ở mục này";
  const hint = isAllEmpty ? "Máy đang tự làm phần còn lại. Bạn có thể bắt đầu truyện mới hoặc xem tiến độ từng chương." : "Đổi mục lọc hoặc bỏ lọc kênh để xem việc khác.";

  return (
    <div className="ui-state">
      <span className="ui-chip" data-tone="ok"><i aria-hidden="true" />Hết việc</span>
      <p className="ui-b">{title}</p>
      <p className="ui-t4">{hint}</p>
      <div className="ui-actions">
        <Link href={NEW_STORY_PATH} className="ui-cta"><Plus size={ICON_SIZE} aria-hidden="true" />Viết truyện mới</Link>
        <Link href={STORIES_HREF} className="ui-ghost">{PROGRESS_LABEL}</Link>
      </div>
    </div>
  );
}

/**
 * Khối "Việc cần bạn": bốn tab loại việc đổi tại chỗ không tải lại trang, tối đa 5 dòng mỗi tab, gấp xếp đầu.
 * @param props - dữ liệu bốn tab
 * @returns khối việc
 */
export function TaskBoard({ data }: { data: HomeTasks }) {
  const [activeTab, setActiveTab] = useState<TaskTab>(data.defaultTab);
  const rows = data.rowsByTab[activeTab] ?? [];
  const total = data.totalByTab[activeTab] ?? 0;
  const activeSummary = data.tabs.find((tab) => tab.tab === activeTab);
  const ownerTotal = data.tabs.filter((tab) => tab.tab !== TaskTab.Machine).reduce((sum, tab) => sum + tab.count, 0);
  const isAllEmpty = data.tabs.every((tab) => tab.count === 0);
  const filterName = data.channelFilterName ?? data.channelFilter;

  return (
    <section className="ui-card ui-tasks" aria-label={TASKS_ARIA_LABEL}>
      <header className="ui-card-head">
        <h2>Việc cần bạn</h2>
        <Link href={STORIES_HREF} className="ui-seeall">Xem hết {ownerTotal}<ArrowRight size={ICON_SIZE} aria-hidden="true" /></Link>
      </header>
      <div className="ui-tabs">
        <div className="ui-pills" role="group" aria-label="Loại việc">
          {data.tabs.map((tab) => (
            <button key={`tab-${tab.tab}`} type="button" aria-pressed={tab.tab === activeTab} title={tab.hint} onClick={() => setActiveTab(tab.tab)}>
              {tab.hasUrgent && <i className="ui-udot" aria-label="có việc gấp" />}{tab.label}<span className="ui-n">{tab.count}</span>
            </button>
          ))}
        </div>
        {data.channelFilter && filterName && <ChannelFilterChip name={filterName} />}
      </div>
      {activeSummary && <p className="ui-tabhint">{activeSummary.hint}</p>}
      {rows.length === 0 ? <EmptyTasks isAllEmpty={isAllEmpty} /> : (
        <>
          <ul className="ui-tasklist">{rows.map((row) => <TaskRow key={row.key} row={row} />)}</ul>
          <div className="ui-foot">
            <span>Đang hiện {Math.min(rows.length, MAX_VISIBLE_TASKS)} trên {total} việc · việc gấp (vạch đỏ) xếp trước, việc cũ mờ dần</span>
            <Link href={STORIES_HREF} className="ui-footlink">Mở bảng Truyện<ArrowRight size={ICON_SIZE} aria-hidden="true" /></Link>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Thẻ lỗi của khối việc: các khối khác vẫn dùng được.
 * @returns thẻ lỗi
 */
export function TaskErrorView() {
  return (
    <section className="ui-card ui-tasks" role="alert" aria-label={TASKS_ARIA_LABEL}>
      <header className="ui-card-head"><h2>Việc cần bạn</h2></header>
      <div className="ui-state">
        <span className="ui-chip" data-tone={StateTone.Bad}><i aria-hidden="true" />Lỗi tải</span>
        <p className="ui-b">Chưa tải được danh sách việc</p>
        <p className="ui-t4">Có thể mạng đang chập chờn. Các khối khác vẫn dùng được; thử tải lại danh sách.</p>
        <Link href={HOME_HREF} prefetch={false} className="ui-ghost">{RELOAD_LABEL}</Link>
      </div>
    </section>
  );
}
