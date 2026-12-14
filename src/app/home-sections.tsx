import { CircleAlert } from "lucide-react";
import Link from "next/link";
import { Section } from "@/components/ui/section";
import type { ChannelHealth } from "@/lib/channel-health";

/** Cỡ biểu tượng cảnh báo (px). */
const ICON_SIZE = 20;
/** Chữ thay cho số chưa có. */
const NO_DATA_TEXT = "chưa có số";
/** Cửa sổ thời gian của số đo (khớp CTR_WINDOW_DAYS). */
const HEALTH_WINDOW_LABEL = "28 ngày";
/** Số chữ số thập phân của CTR. */
const CTR_FRACTION_DIGITS = 1;
/** Định dạng số kiểu Việt Nam. */
const LOCALE = "vi-VN";
/** Trang xem hạn mức AI. */
const USAGE_HREF = "/usage";
/** Câu cảnh báo hết lượt vẽ ảnh. */
const IMAGE_QUOTA_TEXT = "AI vẽ ảnh hết lượt — video mới đang đứng chờ";

/** Dữ liệu cho khối sức khoẻ kênh. */
type ChannelHealthViewProps = {
  /** Sức khoẻ từng kênh, đã theo thứ tự hiển thị. */
  health: ChannelHealth[];
  /** Tên hiển thị theo khoá kênh. */
  names: Record<string, string>;
};

/** Số nguyên theo định dạng vi-VN, hoặc chữ "chưa có số". */
function formatCount(value: number | null): string {
  return value === null ? NO_DATA_TEXT : Math.round(value).toLocaleString(LOCALE);
}

/** CTR một chữ số thập phân kèm %, hoặc chữ "chưa có số". */
function formatCtr(ctrPercent: number | null): string {
  if (ctrPercent === null) {
    return NO_DATA_TEXT;
  }

  const rounded = ctrPercent.toLocaleString(LOCALE, { maximumFractionDigits: CTR_FRACTION_DIGITS });

  return `${rounded}%`;
}

/** Phần trăm làm tròn, hoặc chữ "chưa có số". */
function formatPercent(percent: number | null): string {
  if (percent === null) {
    return NO_DATA_TEXT;
  }

  const rounded = Math.round(percent);

  return `${rounded}%`;
}

/** Một số đo kèm nhãn trong thẻ kênh. */
function HealthMetric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="tabular text-xl font-bold">{value}</dd>
    </div>
  );
}

/** Khối "Sức khoẻ kênh": số gộp của các video đã đồng bộ gần đây, từng kênh một thẻ. */
export function ChannelHealthView({ health, names }: ChannelHealthViewProps) {
  return (
    <Section title="Sức khoẻ kênh">
      <ul className="grid gap-3 lg:grid-cols-2">
        {health.map((item) => (
          <li key={item.channel} className="space-y-2 rounded-xl bg-white/[.03] p-3">
            <p className="text-base font-semibold">{names[item.channel] ?? item.channel}</p>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-muted">Lượt xem</dt>
                <dd className="tabular text-xl font-bold">{formatCount(item.views)}</dd>
                <dd className="text-xs text-muted">{HEALTH_WINDOW_LABEL} · {item.videoCount} video gần nhất</dd>
              </div>
              <HealthMetric label="CTR trung bình" value={formatCtr(item.ctr)} />
              <HealthMetric label="Còn ở phút 2" value={formatPercent(item.min2)} />
            </dl>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Cảnh báo đỏ khi mọi nguồn vẽ ảnh hết lượt hôm nay; còn lượt thì không vẽ gì. */
export function ImageQuotaAlertView({ exhausted }: { exhausted: boolean }) {
  if (!exhausted) {
    return null;
  }

  return (
    <Link href={USAGE_HREF} role="alert" className="flex min-h-12 items-center gap-3 rounded-2xl border border-rose-400/50 bg-rose-500/15 px-4 py-2 text-base font-medium text-rose-200">
      <CircleAlert size={ICON_SIZE} className="shrink-0 text-bad" aria-hidden="true" />
      <span>{IMAGE_QUOTA_TEXT}</span>
    </Link>
  );
}
