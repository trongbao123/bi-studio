import Link from "next/link";
import { CALENDAR_NARROW_DAYS } from "./constants/video-hub.constant";
import type { HubCalendar, HubDay, HubSlot } from "./hub-calendar";
import { hubHref, type HubQuery } from "./hub-query";

/** Đầu vào của lịch đăng. */
interface CalendarProps {
  /** 7 ngày và video hẹn xa hơn. */
  calendar: HubCalendar;
  /** Bộ lọc đang dùng, để bấm ô chỉ mở khung chi tiết. */
  query: HubQuery;
}

/**
 * @param props - ô ngày và địa chỉ mở video
 * @returns một ô lịch; ngày không có video ghi "Trống"
 */
function Day({ day, href }: { day: HubDay; href: string | null }) {
  const body = (
    <>
      <span className="vh-date vh-disp">{day.label}</span>
      {day.slot ? (
        <>
          <span className="vh-slot">{day.slot.time} {day.slot.chapter}{day.more ? ` +${day.more}` : ""}</span>
          <span className="vh-slot" data-tone={day.slot.tone}>{day.slot.state}</span>
        </>
      ) : <span className="vh-empty">Trống</span>}
    </>
  );
  if (!href) {
    return <div className="vh-day" data-today={day.isToday}>{body}</div>;
  }

  return <Link href={href} scroll={false} className="vh-day" data-today={day.isToday}>{body}</Link>;
}

/**
 * Lịch đăng: 7 ô ngày (màn hẹp còn 5) và lối mở video hẹn xa hơn phần đang thấy.
 * @param props - lịch và bộ lọc
 * @returns khối lịch
 */
export function HubCalendarView({ calendar, query }: CalendarProps) {
  const openHref = (slot: HubSlot) => hubHref(query, { open: slot.id, page: query.page, isBoard: false, isExpanded: query.isExpanded });
  const hiddenOnNarrow = calendar.days.slice(CALENDAR_NARROW_DAYS).flatMap((day) => (day.slot ? [day.slot] : []));
  const later = [...hiddenOnNarrow.map((slot) => ({ slot, isNarrowOnly: true })), ...calendar.later.map((slot) => ({ slot, isNarrowOnly: false }))];

  return (
    <section className="vh-cal" aria-label="Lịch đăng">
      <div className="vh-days">
        {calendar.days.map((day) => <Day key={day.key} day={day} href={day.slot ? openHref(day.slot) : null} />)}
      </div>
      {later.length > 0 && (
        <p className="vh-later" data-narrow-only={later.every((entry) => entry.isNarrowOnly)}>
          <span>Hẹn xa hơn</span>
          {later.map(({ slot, isNarrowOnly }) => (
            <Link key={slot.id} href={openHref(slot)} scroll={false} data-narrow-only={isNarrowOnly}>
              <b>{slot.date}</b> {slot.time} {slot.chapter} · <span data-tone={slot.tone}>{slot.state}</span>
            </Link>
          ))}
        </p>
      )}
    </section>
  );
}
