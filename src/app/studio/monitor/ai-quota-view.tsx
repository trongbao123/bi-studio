import { quotaBalance, type LimitRow } from "@/lib/limits";
import { SURFACE_CARD_CLASS } from "@/lib/studio/constants/surface.constant";

/** Thuộc tính khối hạn mức AI. */
interface AiQuotaViewProps {
  /** Hàng hạn mức đã đọc. */
  providers: LimitRow[];
}

/** Chữ khi cửa sổ chưa có số. */
const NOT_MEASURED_TEXT = "chưa đo";

/**
 * Chữ các cửa sổ của một nguồn: nhãn và số dư.
 * @param provider - hàng hạn mức
 * @returns chuỗi nối bằng dấu chấm giữa
 */
function windowsText(provider: LimitRow): string {
  const parts = provider.windows.map((window) => `${window.label} · ${quotaBalance(provider.source, window) ?? NOT_MEASURED_TEXT}`);

  return parts.join(" · ");
}

/**
 * Hạn mức AI gói: chỉ dòng đã đo/xác minh, tên và số được xuống hàng khi thiếu chỗ; phần chưa đo gom một đoạn nói đủ tên.
 * @param props - hàng hạn mức
 * @returns khối hạn mức
 */
export function AiQuotaView({ providers }: AiQuotaViewProps) {
  const known = providers.filter((provider) => provider.source === "api" || provider.source === "measured");
  const unknown = providers.filter((provider) => !known.includes(provider));
  const unknownNames = unknown.map((provider) => provider.name).join(", ");

  return (
    <section className={`${SURFACE_CARD_CLASS} p-4`}>
      <h2 className="text-xl font-bold">Hạn mức AI</h2>
      <ul className="mt-1 divide-y divide-white/5 text-[15px]">
        {known.map((provider) => (
          <li key={provider.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5" title={provider.note ?? undefined}>
            <span className="min-w-0 text-zinc-200">{provider.name}</span>
            <span className="text-[13.5px] text-muted">{windowsText(provider)}</span>
          </li>
        ))}
      </ul>
      {unknown.length > 0 ? <p className="mt-2 text-[13.5px] text-muted">Chưa đo: {unknownNames}</p> : null}
    </section>
  );
}
