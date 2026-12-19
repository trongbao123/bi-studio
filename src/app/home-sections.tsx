import Link from "next/link";
import { STAGE_LABELS } from "@/lib/story-flow/flow";
import type { StoryRow } from "@/lib/story-flow/board";
import { describeChannelProgress, describeDeadline, type TodayGroups } from "@/lib/story-flow/today";

/** Định dạng số kiểu Việt Nam. */
const LOCALE = "vi-VN";

/** Trang Truyện, nơi xem tiến độ khi hết việc. */
const STORIES_HREF = "/stories";

/** Trang Kênh, xem chi tiết sức khoẻ kênh. */
const ANALYTICS_HREF = "/studio/analytics";

/** Chữ thay nút khi máy đang làm. */
const MACHINE_WORKING_TEXT = "Máy đang làm";

/** Chữ số liệu chưa có. */
const NO_FIGURE_TEXT = "—";

/** Một nhóm việc trên Hôm nay. */
interface GroupSpec {
  /** Tên nhóm hiện cạnh tiêu đề. */
  title: string;
  /** Một câu giải thích nhóm. */
  hint: string;
  /** Class màu nhãn nhóm. */
  tagClass: string;
  /** Class vạch màu bên trái dòng. */
  barClass: string;
  /** Các dòng của nhóm. */
  rows: StoryRow[];
}

/** Dữ liệu cho khối việc cần làm. */
type TodayGroupsViewProps = {
  /** Ba nhóm việc. */
  groups: TodayGroups;
  /** Bây giờ, để tính hạn. */
  now: Date;
};

/** Một kênh trong khối sức khoẻ. */
export interface ChannelHealthCard {
  /** Khoá kênh. */
  channel: string;
  /** Tên hiển thị. */
  name: string;
  /** Giờ xem 12 tháng; null khi chưa có số. */
  hours: number | null;
  /** Mốc giờ xem. */
  goalHours: number;
  /** Số đăng ký; null khi chưa có số. */
  subs: number | null;
  /** Mốc đăng ký. */
  goalSubs: number;
}

/**
 * Số nguyên theo định dạng vi-VN, hoặc gạch ngang khi chưa có số.
 * @param value - số cần hiện
 * @returns chữ hiển thị
 */
function formatFigure(value: number | null): string {
  return value === null ? NO_FIGURE_TEXT : Math.round(value).toLocaleString(LOCALE);
}

/**
 * Một dòng việc: nhãn bước, tên chương, lý do, hạn và đúng một nút chính.
 * @param props - hàng, class vạch màu, giờ hiện tại
 * @returns dòng việc
 */
function TaskRow({ row, barClass, now }: { row: StoryRow; barClass: string; now: Date }) {
  const { flow } = row;
  const deadline = describeDeadline(flow, now);
  const deadlineClass = deadline.isOverdue ? "font-semibold text-danger" : "text-muted";

  return (
    <li className={`grid gap-x-4 gap-y-2 border-t border-border px-5 py-4 sm:grid-cols-[9.5rem_minmax(0,1fr)_7.5rem_13rem] sm:items-center ${barClass}`}>
      <div className="flex flex-col items-start gap-1">
        <span className="text-sm font-semibold">{STAGE_LABELS[flow.stage]}</span>
        <span className="rounded-lg bg-panel-2 px-2.5 py-0.5 text-sm font-semibold">{flow.stateLabel}</span>
      </div>
      <div className="min-w-0">
        <p className="line-clamp-2 text-base font-semibold leading-snug">Chương {row.chapterNo}: {row.title}</p>
        <p className="mt-0.5 text-sm text-muted">{row.channelLabel} · {flow.reason}</p>
      </div>
      <p className={`tabular text-sm sm:text-right ${deadlineClass}`}>{deadline.text}</p>
      {flow.action ? (
        <Link href={flow.action.href} className="btn-solid w-full">{flow.action.label}</Link>
      ) : (
        <p className="text-center text-sm font-medium text-muted">{MACHINE_WORKING_TEXT}</p>
      )}
    </li>
  );
}

/**
 * Các nhóm việc theo thứ tự hiển thị.
 * @param groups - ba nhóm việc
 * @returns các nhóm, có thể rỗng từng nhóm
 */
function groupSpecs(groups: TodayGroups): GroupSpec[] {
  return [
    { title: "Gấp", hint: "Đang làm kênh chậm hoặc lỡ giờ đăng", tagClass: "bg-bad-bg text-[#ff8585]", barClass: "shadow-[inset_4px_0_0_var(--danger)]", rows: groups.urgent },
    { title: "Đến lượt bạn", hint: "Làm lúc rảnh trong hôm nay", tagClass: "bg-accent-2/15 text-accent-2", barClass: "shadow-[inset_4px_0_0_var(--accent)]", rows: groups.yours },
    { title: "Máy đang tự làm", hint: "Không cần bạn bấm gì", tagClass: "bg-panel-2 text-muted", barClass: "", rows: groups.machine },
  ];
}

/**
 * Khối việc cần làm: ba nhóm Gấp / Đến lượt bạn / Máy đang tự làm; nhóm rỗng không vẽ.
 * @param props - ba nhóm việc và giờ hiện tại
 * @returns khối việc
 */
export function TodayGroupsView({ groups, now }: TodayGroupsViewProps) {
  const specs = groupSpecs(groups).filter((spec) => spec.rows.length > 0);

  return (
    <section aria-label="Việc cần làm" className="overflow-hidden rounded-[14px] border border-border bg-panel">
      {specs.map((spec) => (
        <div key={spec.title}>
          <div className="flex items-center gap-3 px-5 pb-2 pt-4 text-sm font-bold text-muted">
            <span className={`rounded-lg px-2.5 py-0.5 ${spec.tagClass}`}>{spec.title}</span>
            {spec.hint}
          </div>
          <ul>
            {spec.rows.map((row) => <TaskRow key={row.chapterId} row={row} barClass={spec.barClass} now={now} />)}
          </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * Trạng thái hết việc kèm lối xem tiến độ.
 * @returns khối trạng thái trống
 */
export function TodayEmptyView() {
  return (
    <section aria-label="Việc cần làm" className="rounded-[14px] border border-border bg-panel p-8 text-center">
      <h2 className="text-[26px] font-bold">Hết việc rồi</h2>
      <p className="mt-2 text-base text-muted">Máy đang tự làm phần còn lại. Bạn có thể xem tiến độ từng chương.</p>
      <Link href={STORIES_HREF} className="btn-solid mt-5">Xem tiến độ</Link>
    </section>
  );
}

/**
 * Trạng thái lỗi tải kèm nút Tải lại.
 * @returns khối trạng thái lỗi
 */
export function TodayErrorView() {
  return (
    <section aria-label="Việc cần làm" role="alert" className="rounded-[14px] border border-border bg-panel p-8 text-center">
      <h2 className="text-[26px] font-bold">Chưa tải được danh sách việc</h2>
      <p className="mt-2 text-base text-muted">Có thể mạng đang chập chờn. Thử tải lại, danh sách sẽ hiện nếu kết nối ổn.</p>
      <Link href="/" prefetch={false} className="btn-solid mt-5">Tải lại</Link>
    </section>
  );
}

/**
 * Một thanh tiến độ tới mốc kèm số "hiện có / mốc".
 * @param props - nhãn, phần trăm, số hiện có và mốc
 * @returns hàng tiến độ
 */
function GoalBar({ label, percent, value, goal }: { label: string; percent: number; value: number | null; goal: number }) {
  return (
    <div className="mt-2 grid grid-cols-[8rem_minmax(0,1fr)_7rem] items-center gap-3 text-sm">
      <span>{label}</span>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded bg-panel-2">
        <i className="block h-full bg-accent-2" style={{ width: `${percent}%` }} />
      </div>
      <span className="tabular text-right">{formatFigure(value)} / {goal.toLocaleString(LOCALE)}</span>
    </div>
  );
}

/**
 * Khối "Hai kênh của bạn": mỗi kênh một câu nhận xét và hai thanh tới mốc kiếm tiền.
 * @param props - các kênh cần hiện
 * @returns khối sức khoẻ kênh
 */
export function ChannelHealthView({ channels }: { channels: ChannelHealthCard[] }) {
  return (
    <aside aria-label="Hai kênh của bạn" className="overflow-hidden rounded-[14px] border border-border bg-panel">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <h2 className="text-base font-bold">Hai kênh của bạn</h2>
        <Link href={ANALYTICS_HREF} className="text-sm text-muted hover:text-foreground">Xem chi tiết ›</Link>
      </div>
      {channels.map((card) => {
        const progress = describeChannelProgress(card);

        return (
          <div key={card.channel} className="border-t border-border p-5 first:border-t-0">
            <h3 className="text-base font-bold">{card.name}</h3>
            <p className="mb-3 mt-2 text-base">{progress.sentence}</p>
            <GoalBar label="Giờ xem" percent={progress.hoursPercent} value={card.hours} goal={card.goalHours} />
            <GoalBar label="Người đăng ký" percent={progress.subsPercent} value={card.subs} goal={card.goalSubs} />
          </div>
        );
      })}
    </aside>
  );
}
