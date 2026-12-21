"use client";

import { ArrowRight, Plus, X } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { setViewChannelAction } from "@/app/actions";
import { ALL_CHANNELS_VALUE } from "@/components/shell/constants/shell.constant";
import { MAX_VISIBLE_TASKS } from "@/lib/home/constants/home.constant";
import { StateTone } from "@/lib/home/enums/StateTone.enum";
import type { TaskTab } from "@/lib/home/enums/TaskTab.enum";
import { FlowStepState } from "@/lib/home/enums/FlowStepState.enum";
import type { TaskRowModel } from "@/lib/home/task-row-model";
import { BADGE_ICON_SIZE, FILTER_ICON_SIZE, HOME_HREF, ICON_SIZE, NEW_STORY_PATH, PROGRESS_LABEL, RELOAD_LABEL, STAGE_ICONS, STORIES_HREF, TASKS_ARIA_LABEL, TILE_KEYS } from "./constants/home-view.constant";
import type { HomeTasks } from "./load-tasks";
import { ScoreView } from "./score-view";

/** Chữ nút ở dòng máy tự làm, không có nút. */
const MACHINE_TEXT = "Máy đang làm";

/**
 * Ô thumbnail: ảnh bìa nếu có, không thì ô chữ nền màu theo chương.
 * @param props - dòng việc
 * @returns ô thumbnail
 */
function TaskThumb({ row, tile }: { row: TaskRowModel; tile: string }) {
  if (row.coverUrl) {
    // eslint-disable-next-line @next/next/no-img-element -- ảnh bìa lấy qua /api/videos, đã có Cache-Control immutable
    return <img className="ui-thumb" src={row.coverUrl} alt="" loading="lazy" decoding="async" />;
  }

  return <div className="ui-thumb" data-tile={tile} aria-hidden="true">{row.thumbText}</div>;
}

/**
 * Dải tám bước quy trình của chương.
 * @param props - dòng việc
 * @returns danh sách bước
 */
function TaskFlow({ row }: { row: TaskRowModel }) {
  return (
    <ol className="ui-flow" aria-label="Quy trình chương">
      {row.steps.map((step) => (
        <li key={`step-${step.key}`} data-state={step.state}>
          <i aria-hidden="true" />{step.label}
          {step.state === FlowStepState.Failed && <span className="sr-only"> (đang lỗi)</span>}
        </li>
      ))}
    </ol>
  );
}

/**
 * Một dòng việc: thumbnail, tiêu đề, kênh · bước · lý do, dải quy trình, điểm, chip, tuổi, hạn và đúng một nút.
 * @param props - dòng việc
 * @returns dòng việc
 */
function TaskRow({ row }: { row: TaskRowModel }) {
  const Icon = STAGE_ICONS[row.stageIcon];
  const tile = TILE_KEYS[row.tileIndex % TILE_KEYS.length];
  const { deadline } = row;

  return (
    <li className="ui-task" data-urgent={row.isUrgent} data-old={row.age.isOld}>
      <div className="ui-tw">
        <TaskThumb row={row} tile={tile} />
        <span className="ui-tbadge" data-tone={row.chipTone} title={row.stageLabel}><Icon size={BADGE_ICON_SIZE} aria-hidden="true" /></span>
      </div>
      <div className="ui-tmain">
        <p className="ui-title">{row.age.isNew && <i className="ui-unread" title="Mới" />}{row.title}</p>
        <p className="ui-sub"><i className="ui-cdot" data-ch={row.channel} aria-hidden="true" /><span>{row.channelName} · {row.stageLabel} · {row.reason}</span></p>
        <TaskFlow row={row} />
      </div>
      <div className="ui-foot-row">
        <div className="ui-meta">
          <div className="ui-sc"><ScoreView score={row.score} /></div>
          <div className="ui-st"><span className="ui-chip" data-tone={row.chipTone}><i aria-hidden="true" />{row.chipLabel}</span></div>
          <div className="ui-age">
            <b>{row.age.text}</b>
            {deadline.text && <span data-late={deadline.isOverdue}>{deadline.text}</span>}
          </div>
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
  const ownerTotal = data.tabs.filter((tab) => tab.tab !== data.tabs[data.tabs.length - 1].tab).reduce((sum, tab) => sum + tab.count, 0);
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
