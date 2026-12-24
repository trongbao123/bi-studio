import Link from "next/link";
import { CALENDAR_NARROW_DAYS } from "./constants/video-hub.constant";
import type { HubCalendar, HubDay, HubPublishSlot } from "./hub-calendar";
import { hubHref, type HubQuery } from "./hub-query";

interface CalendarProps {
  calendar: HubCalendar;
  query: HubQuery;
}

function Slot({ slot, href, isAlone }: Readonly<{ slot: HubPublishSlot; href: string; isAlone: boolean }>) {
  return (
    <Link href={href} scroll={false} className="vh-slotlink" title={`${slot.chapter} · ${slot.state}`}>
      <span className="vh-slot">{slot.time} {slot.chapter}</span>
      <span className="vh-slot" data-tone={slot.tone} hidden={!isAlone}>{slot.state}</span>
      {!isAlone && <i data-tone={slot.tone} aria-hidden="true" />}
    </Link>
  );
}

function Day({ day, openHref }: Readonly<{ day: HubDay; openHref: (slot: HubPublishSlot) => string }>) {
  const isAlone = day.slots.length === 1;

  return (
    <div className="vh-day" data-today={day.isToday}>
      <span className="vh-date vh-disp">{day.label}</span>
      {day.slots.map((slot) => <Slot key={slot.id} slot={slot} href={openHref(slot)} isAlone={isAlone} />)}
      {day.slots.length === 0 && <span className="vh-empty">Trống</span>}
    </div>
  );
}

/**
 * Lịch đăng: 7 ô ngày (màn hẹp còn 5) và lối mở video hẹn xa hơn phần đang thấy.
 * @param props - lịch và bộ lọc
 * @returns khối lịch
 */
export function HubCalendarView({ calendar, query }: Readonly<CalendarProps>) {
  const openHref = (slot: HubPublishSlot) => hubHref({ query, change: { open: slot.id, page: query.page, isBoard: false, isExpanded: query.isExpanded } });
  const hiddenOnNarrow = calendar.days.slice(CALENDAR_NARROW_DAYS).flatMap((day) => day.slots);
  const later = [...hiddenOnNarrow.map((slot) => ({ slot, isNarrowOnly: true })), ...calendar.later.map((slot) => ({ slot, isNarrowOnly: false }))];

  return (
    <section className="vh-cal" aria-label="Lịch đăng">
      <div className="vh-days">
        {calendar.days.map((day) => <Day key={day.key} day={day} openHref={openHref} />)}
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
