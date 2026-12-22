import type { ReactNode } from "react";
import { AlertTriangle, Check, CheckCircle2, Clock3, XCircle, type LucideIcon } from "lucide-react";
import { RoleStatus } from "@/lib/crew/enums/RoleStatus.enum";
import { LevelTone } from "./enums/LevelTone.enum";
import { DeltaDirection } from "./enums/DeltaDirection.enum";
import { formatDelta, MISSING } from "./team-format";

/** Đảo hướng khi giảm mới là tốt (độ trễ, lỗi). */
const OPPOSITE: Record<DeltaDirection, DeltaDirection> = { [DeltaDirection.Up]: DeltaDirection.Down, [DeltaDirection.Down]: DeltaDirection.Up, [DeltaDirection.Flat]: DeltaDirection.Flat };

/** Thông tin hiển thị của một trạng thái vai. */
type StatusStyle = {
  /** Chữ trạng thái. */
  label: string;
  /** Lớp màu của chip. */
  tone: LevelTone;
};

/** Chữ và màu chip cho từng trạng thái vai. */
export const STATUS_STYLE: Record<RoleStatus, StatusStyle> = {
  [RoleStatus.Working]: { label: "Đang làm", tone: LevelTone.Run },
  [RoleStatus.Idle]: { label: "Rảnh", tone: LevelTone.Idle },
  [RoleStatus.Error]: { label: "Lỗi", tone: LevelTone.Bad },
  [RoleStatus.Limited]: { label: "Hết lượt", tone: LevelTone.Warn },
  [RoleStatus.Off]: { label: "Đang tắt", tone: LevelTone.Idle },
};

/**
 * Chip trạng thái có chấm màu và chữ (không chỉ dùng màu).
 * @param props - trạng thái vai
 * @param props.status - trạng thái cần hiển thị
 * @returns chip trạng thái
 */
export function StatusChip({ status }: { status: RoleStatus }) {
  const style = STATUS_STYLE[status];

  return <span className={`ag-chip ag-${style.tone}`}><i />{style.label}</span>;
}

/**
 * Thẻ có tiêu đề, biểu tượng và phần chú thích bên phải.
 * @param props - nội dung thẻ
 * @param props.title - tiêu đề
 * @param props.icon - biểu tượng bên trái tiêu đề
 * @param props.hint - chú thích nhỏ bên phải tiêu đề
 * @param props.className - lớp thêm cho thẻ
 * @param props.children - phần thân
 * @returns thẻ
 */
export function Card({ title, icon: Icon, hint, className = "", children }: { title: string; icon: LucideIcon; hint?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`ag-card ${className}`}>
      <header>
        <h2><span className="ag-hi"><Icon className="ag-i" aria-hidden="true" /></span>{title}</h2>
        {hint ? <span className="ag-hint">{hint}</span> : null}
      </header>
      {children}
    </section>
  );
}

/**
 * Thẻ số liệu: nhãn, giá trị lớn, so với kỳ trước (chỉ hiện khi so được).
 * @param props - nội dung thẻ
 * @param props.label - nhãn
 * @param props.value - giá trị lớn
 * @param props.unit - đơn vị nhỏ sau giá trị
 * @param props.change - tỉ lệ đổi so với kỳ trước, null thì không hiện
 * @param props.goodWhenDown - giảm là tốt (độ trễ, lỗi)
 * @param props.note - dòng chú thích dưới
 * @param props.compareLabel - nhãn kỳ so sánh
 * @returns thẻ KPI
 */
export function Kpi({ label, value, unit, change = null, goodWhenDown = false, note, compareLabel }: { label: string; value: string; unit?: string; change?: number | null; goodWhenDown?: boolean; note?: ReactNode; compareLabel?: string }) {
  const delta = formatDelta(change);
  const tone = delta && goodWhenDown ? OPPOSITE[delta.direction] : delta?.direction;

  return (
    <div className="ag-kpi">
      <div className="ag-lb">{label}</div>
      <div className="ag-v">{value}{unit ? <small>{unit}</small> : null}</div>
      {delta ? <div className="ag-drow"><span className={`ag-delta ag-${tone}`}>{delta.text}</span><span className="ag-cmp">{compareLabel}</span></div> : null}
      {note ? <div className="ag-ex">{note}</div> : null}
    </div>
  );
}

/**
 * Chữ "—" kèm giải thích vì sao chưa đo được.
 * @param props - nội dung
 * @param props.reason - lý do không đo được
 * @returns dòng chú thích
 */
export function Unmeasured({ reason }: { reason: string }) {
  return <span className="ag-t3 ag-mute">{MISSING} <span title={reason}>({reason})</span></span>;
}

/**
 * Trạng thái rỗng, đang tải hoặc lỗi của một khối.
 * @param props - nội dung
 * @param props.title - tiêu đề ngắn
 * @param props.children - mô tả
 * @param props.alert - true thì báo lỗi (role alert)
 * @returns khối trạng thái
 */
export function StateBlock({ title, children, alert = false }: { title: string; children: ReactNode; alert?: boolean }) {
  return (
    <div className="ag-state" role={alert ? "alert" : "status"}>
      <p className="ag-b">{title}</p>
      <p className="ag-t3 ag-mute">{children}</p>
    </div>
  );
}

/** Biểu tượng theo mức độ của mục sẵn sàng/cần xử lý. */
export const LEVEL_ICON: Partial<Record<LevelTone, LucideIcon>> = { [LevelTone.Ok]: CheckCircle2, [LevelTone.Warn]: AlertTriangle, [LevelTone.Bad]: XCircle };

/**
 * Biểu tượng tick/đồng hồ dùng trong danh sách.
 * @returns hai biểu tượng dùng chung
 */
export const LIST_ICONS = { check: Check, clock: Clock3 };
