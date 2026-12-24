import { MINUTES_PER_HOUR, MS_PER_MINUTE, SCHEDULE_TIGHT_HOURS, SCHEDULE_WATCH_HOURS } from "./constants/monitor.constant";
import { ScheduleState } from "./enums/ScheduleState.enum";
import type { Schedule } from "./monitor.types";

/** Đầu vào xét giờ hẹn đăng. */
export interface ScheduleInput {
  /** Giờ hẹn đăng. */
  publishAt: Date | null;
  /** Bây giờ. */
  now: Date;
}

function stateOfHours(hoursLeft: number): ScheduleState {
  if (hoursLeft < 0) {
    return ScheduleState.Late;
  }

  if (hoursLeft < SCHEDULE_TIGHT_HOURS) {
    return ScheduleState.Tight;
  }

  return hoursLeft <= SCHEDULE_WATCH_HOURS ? ScheduleState.Watch : ScheduleState.OnTime;
}

/**
 * Video còn kịp giờ hẹn đăng không.
 * @param input - giờ hẹn và bây giờ
 * @returns mức kịp và số giờ còn lại
 */
export function describeSchedule({ publishAt, now }: ScheduleInput): Schedule {
  if (!publishAt) {
    return { state: ScheduleState.Unscheduled, hoursLeft: null };
  }

  const hoursLeft = (publishAt.getTime() - now.getTime()) / (MS_PER_MINUTE * MINUTES_PER_HOUR);

  return { state: stateOfHours(hoursLeft), hoursLeft };
}
