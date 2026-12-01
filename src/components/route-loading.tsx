import { BrandMark } from "@/components/brand-mark";

/** Màn chờ có thương hiệu cho trang chậm: logo thở + vệt sáng chạy ngang (CSS thuần, transform/opacity). */
export function RouteLoading({ label = "Đang mở…" }: { label?: string }) {
  return (
    <div className="brand-loading" role="status" aria-live="polite">
      <div className="brand-loading-mark">
        <BrandMark size={64} />
      </div>
      <div className="brand-loading-streaks" aria-hidden>
        <i /><i /><i />
      </div>
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}
