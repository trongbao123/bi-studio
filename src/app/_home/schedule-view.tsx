import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Plus, Zap } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Bone } from "@/components/skeletons";
import { WEEK_OFFSET_MAX, WEEK_OFFSET_MIN } from "@/lib/home/constants/home.constant";
import { DayGap } from "@/lib/home/enums/DayGap.enum";
import type { WeekDay, WeekEvent } from "@/lib/home/week-schedule";
import { clampWeekOffset, groupAgenda } from "@/lib/home/week-schedule";
import { CardFrame, ErrorBody } from "./card-states";
import {
  EVENT_STATUS_TEXT, EVENT_STATUS_TONE, HEAD_ICON_SIZE, HOME_HREF, ICON_SIZE, SCHEDULE_ARIA_LABEL, SCHEDULE_PATH,
} from "./constants/home-view.constant";
import { SectionStatus } from "./enums/SectionStatus.enum";
import { loadHomeSchedule, type HomeSchedule } from "./load-schedule";
import { settleSection } from "./section";

/**
 * Đường dẫn của một tuần lệch so với tuần này.
 * @param weekOffset - số tuần lệch
 * @returns "/" cho tuần này, "/?tuan=N" cho tuần khác
 */
function weekHref(weekOffset: number): string {
  if (weekOffset === 0) {
    return HOME_HREF;
  }

  return `${HOME_HREF}?tuan=${weekOffset}`;
}

/**
 * Nút chuyển tuần: liên kết, hoặc ô bị khoá ở mốc −8 / +4.
 * @param props - nhãn, tuần đích, cờ khoá và chiều mũi tên
 * @returns nút chuyển tuần
 */
function WeekNav({ label, target, isDisabled, isNext }: { label: string; target: number; isDisabled: boolean; isNext: boolean }) {
  const Icon = isNext ? ChevronRight : ChevronLeft;
  if (isDisabled) {
    return <span className="ui-iconbtn" aria-disabled="true" aria-label={label}><Icon size={ICON_SIZE} aria-hidden="true" /></span>;
  }

  return <Link href={weekHref(target)} className="ui-iconbtn" aria-label={label}><Icon size={ICON_SIZE} aria-hidden="true" /></Link>;
}

/**
 * Một giờ đăng: dòng 1 giờ đậm, tên kênh mờ và chip trạng thái; dòng 2 tên video một dòng.
 * @param props - giờ đăng và tên kênh
 * @returns mục giờ đăng
 */
function AgendaEvent({ event, channelName }: { event: WeekEvent; channelName: string }) {
  return (
    <div className="ui-ag-ev" data-ch={event.channel} data-late={event.isLate}>
      <div className="ui-ag-top">
        <b className="ui-ag-t">{event.timeText}</b>
        <span className="ui-ag-ch">{channelName}</span>
        <span className="ui-chip" data-tone={EVENT_STATUS_TONE[event.status]}>{event.isLate ? "Trễ giờ" : EVENT_STATUS_TEXT[event.status]}</span>
      </div>
      <span className="ui-ag-n">Ch.{event.chapterNo} · {event.title}</span>
    </div>
  );
}

/**
 * Dòng báo ngày thiếu video kèm liên kết xếp video.
 * @param props - kiểu thiếu và tên các kênh thiếu
 * @returns dòng gạch đứt
 */
function AgendaGap({ gap, names }: { gap: DayGap; names: string[] }) {
  const text = gap === DayGap.Empty ? "Trống — chưa hẹn video nào" : `Thiếu ${names.join(", ")}`;

  return (
    <div className="ui-ag-gap">
      <Plus size={ICON_SIZE} aria-hidden="true" />
      <span>{text}</span>
      <Link href={SCHEDULE_PATH}>Xếp video</Link>
    </div>
  );
}

/**
 * Một ngày trong agenda.
 * @param props - ngày và hàm tra tên kênh
 * @returns dòng ngày
 */
function AgendaDay({ day, nameOf }: { day: WeekDay; nameOf: (key: string) => string }) {
  return (
    <li className="ui-ag-day" data-today={day.isToday}>
      <div className="ui-ag-d"><span>{day.weekday}</span><b>{day.dayOfMonth}</b>{day.isToday && <em>Hôm nay</em>}</div>
      <div className="ui-ag-list">
        {day.events.map((event) => <AgendaEvent key={`ev-${event.channel}-${event.at.getTime()}-${event.chapterNo}`} event={event} channelName={nameOf(event.channel)} />)}
        {day.gap !== DayGap.None && <AgendaGap gap={day.gap} names={day.missingChannels.map(nameOf)} />}
      </div>
    </li>
  );
}

/**
 * Dòng gom các ngày trống: "T4, T6, CN trống" kèm một link xếp video.
 * @param props - các ngày trống
 * @returns dòng gom
 */
function EmptyRun({ days }: { days: WeekDay[] }) {
  const names = days.map((day) => day.weekday).join(", ");

  return (
    <li className="ui-ag-day ui-ag-run">
      <div className="ui-ag-gap">
        <Plus size={ICON_SIZE} aria-hidden="true" />
        <span>{names} trống</span>
        <Link href={SCHEDULE_PATH}>Xếp video</Link>
      </div>
    </li>
  );
}

/**
 * Thẻ lịch đăng tuần Thứ Hai → Chủ Nhật: mỗi ngày một dòng, hôm nay nổi, ngày thiếu video gạch đứt, kèm giờ đẹp khi có.
 * @param props - lịch tuần đã tính xong
 * @returns thẻ lịch
 */
export function ScheduleView({ data }: { data: HomeSchedule }) {
  const action = <Link href={SCHEDULE_PATH} className="ui-seeall">Xem hết<ArrowRight size={ICON_SIZE} aria-hidden="true" /></Link>;
  const nameOf = (key: string) => data.channelNames[key] ?? key;

  return (
    <CardFrame label={SCHEDULE_ARIA_LABEL} title={SCHEDULE_ARIA_LABEL} icon={<CalendarDays size={HEAD_ICON_SIZE} />} action={action} className="ui-schedule">
      <div className="ui-cal-nav">
        <WeekNav label="Tuần trước" target={data.weekOffset - 1} isDisabled={data.weekOffset <= WEEK_OFFSET_MIN} isNext={false} />
        <div className="ui-month">{data.rangeLabel}</div>
        <WeekNav label="Tuần sau" target={data.weekOffset + 1} isDisabled={data.weekOffset >= WEEK_OFFSET_MAX} isNext />
      </div>
      {data.best && (
        <div className="ui-best"><Zap size={ICON_SIZE} aria-hidden="true" /><span><b>Giờ đẹp:</b> {data.best.time}, lượt xem 2 ngày đầu cao nhất ({data.best.videos} video)</span></div>
      )}
      <ol className="ui-agenda">
        {groupAgenda(data.days).map((item) => (item.kind === "day" ? <AgendaDay key={`day-${item.day.dayKey}`} day={item.day} nameOf={nameOf} /> : <EmptyRun key="empty-run" days={item.days} />))}
      </ol>
    </CardFrame>
  );
}

/**
 * Thẻ lịch khi không đọc được.
 * @returns thẻ lỗi
 */
export function ScheduleErrorView() {
  return (
    <CardFrame label={SCHEDULE_ARIA_LABEL} title={SCHEDULE_ARIA_LABEL} icon={<CalendarDays size={HEAD_ICON_SIZE} />} role="alert">
      <ErrorBody title="Chưa tải được lịch đăng" hint="Các khối khác vẫn dùng được." />
    </CardFrame>
  );
}

/**
 * Khung xương thẻ lịch.
 * @returns khung xương
 */
export function ScheduleSkeleton() {
  return (
    <CardFrame label={SCHEDULE_ARIA_LABEL} title={SCHEDULE_ARIA_LABEL} icon={<CalendarDays size={HEAD_ICON_SIZE} />} isBusy>
      <div className="ui-sk"><Bone className="h-9 w-full rounded-md" /><Bone className="h-20 w-full rounded-lg" /><Bone className="h-20 w-full rounded-lg" /></div>
    </CardFrame>
  );
}

/**
 * Lịch đăng của phạm vi đang xem; tuần lấy từ `?tuan=`, lỗi đọc chỉ làm thẻ này hiện trạng thái lỗi.
 * @param props - tham số URL của trang
 * @returns thẻ lịch
 */
export async function ScheduleSection({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const query = await searchParams;
  const weekParam = Array.isArray(query.tuan) ? query.tuan[0] : query.tuan;
  const weekOffset = clampWeekOffset(weekParam);
  const section = await settleSection("lịch đăng", () => loadHomeSchedule(new Date(), weekOffset));
  if (section.status === SectionStatus.Failed) {
    return <ScheduleErrorView />;
  }

  return <ScheduleView data={section.data} />;
}
