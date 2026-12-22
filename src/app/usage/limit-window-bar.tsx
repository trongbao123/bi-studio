import { untilText } from "@/lib/ai/sources";
import type { LimitWindow } from "@/lib/limits";
import { QUOTA_LOCALE, QUOTA_NO_VALUE_TEXT, QUOTA_PERCENT_SCALE, QUOTA_TONE_COLOR } from "@/lib/studio/constants/quota-tone.constant";
import { SURFACE_MUTED_TEXT_CLASS } from "@/lib/studio/constants/surface.constant";
import { QuotaTone } from "@/lib/studio/enums/QuotaTone.enum";
import { resetClockText } from "@/lib/studio/reset-clock";
import { quotaTone } from "@/lib/studio/quota-tone";

/** Thuộc tính thanh một cửa sổ hạn mức. */
interface LimitWindowBarProps {
  /** Cửa sổ hạn mức. */
  window: LimitWindow;
  /** Bây giờ, để tính còn bao lâu tới mốc làm mới. */
  now: Date;
}

/**
 * Chữ nhãn mức: chỉ hiện khi sắp cạn hoặc hết.
 * @param tone - mức dùng
 * @returns nhãn, rỗng khi còn ổn hoặc thiếu số
 */
function toneBadgeText(tone: QuotaTone): string {
  if (tone === QuotaTone.Out) {
    return "Đã hết";
  }

  return tone === QuotaTone.NearlyOut ? "Sắp cạn" : "";
}

/**
 * Chữ "đã dùng / tổng đơn vị" hoặc phần trăm, dấu gạch khi không có số.
 * @param limitWindow - cửa sổ hạn mức
 * @returns chữ hiển thị
 */
function amountTextOf(limitWindow: LimitWindow): string {
  const { used, total, unit, percent } = limitWindow;
  if (used === null) {
    return percent === null ? QUOTA_NO_VALUE_TEXT : `${percent}%`;
  }

  const usedText = used.toLocaleString(QUOTA_LOCALE);
  if (total === null) {
    return `${usedText} ${unit} (chưa rõ mốc)`;
  }

  const totalText = total.toLocaleString(QUOTA_LOCALE);

  return `${usedText} / ${totalText} ${unit}`;
}

/**
 * Dòng mốc làm mới, rỗng khi cửa sổ không có mốc.
 * @param resetsAt - mốc làm mới (ISO) hoặc null
 * @param now - bây giờ
 * @returns chữ hiển thị
 */
function resetTextOf(resetsAt: string | null, now: Date): string {
  if (resetsAt === null) {
    return "";
  }

  const resetDate = new Date(resetsAt);
  const clock = resetClockText(resetDate);
  if (resetDate.getTime() <= now.getTime()) {
    return `Đã làm mới ${clock}`;
  }

  const remaining = untilText(resetDate, now);

  return `Làm mới ${clock} · ${remaining}`;
}

/**
 * Thanh một cửa sổ hạn mức: tên, số đã dùng, thanh theo mức, nhãn sắp cạn từ 90%, mốc làm mới nếu có.
 * @param props - cửa sổ và thời điểm hiện tại
 * @returns khối thanh
 */
export function LimitWindowBar({ window: limitWindow, now }: LimitWindowBarProps) {
  const { percent, used, total } = limitWindow;
  const tone = quotaTone(percent);
  const color = QUOTA_TONE_COLOR[tone];
  const badge = toneBadgeText(tone);
  const resetText = resetTextOf(limitWindow.resetsAt, now);
  const hasRatio = percent !== null && used !== null;
  const showsPercentSuffix = hasRatio && total !== null;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-[15px]">
        <span className="truncate font-semibold">{limitWindow.label}</span>
        <span className="tabular-nums">
          {amountTextOf(limitWindow)}
          {showsPercentSuffix ? <span className={SURFACE_MUTED_TEXT_CLASS}> · {percent}%</span> : null}
          {badge ? <span className="ml-2 rounded-full px-2 py-0.5 text-[13.5px] font-semibold" style={{ color }}>{badge}</span> : null}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[var(--track,#262b3a)]" role="progressbar" aria-valuenow={percent ?? undefined} aria-valuemin={0} aria-valuemax={QUOTA_PERCENT_SCALE} aria-label={limitWindow.label}>
        {percent === null ? null : <div className="h-full rounded-full" style={{ width: `${percent}%`, background: color }} />}
      </div>
      {resetText ? <p className={SURFACE_MUTED_TEXT_CLASS}>{resetText}</p> : null}
    </div>
  );
}
