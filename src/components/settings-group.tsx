import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import type { StatusTone, StatusView } from "@/lib/settings-status";
import { SURFACE_CARD_CLASS, SURFACE_ICON_BOX_CLASS } from "@/lib/studio/constants/surface.constant";

const CHEVRON_SIZE = 20;

const CHIP: Record<StatusTone, string> = {
  ok: "chip-ok",
  warn: "chip-warn",
  bad: "chip-bad",
  idle: "chip-idle",
};

/** Nhãn trạng thái màu + chữ: nhìn là biết đã kết nối, thiếu hay lỗi. */
export function StatusChip({ view }: { view: StatusView }) {
  return <span className={`chip ${CHIP[view.tone]} shrink-0 whitespace-nowrap !text-sm`}>{view.label}</span>;
}

type Props = { title: string; hint?: string; icon: ReactNode; status?: StatusView; defaultOpen?: boolean; children: ReactNode };

/** Một nhóm cài đặt gập/mở: dòng tiêu đề cao ≥56px, trạng thái nằm ngay trên dòng để khỏi phải mở ra mới biết. */
export function SettingsGroup({ title, hint, icon, status, defaultOpen = false, children }: Props) {
  return (
    <details open={defaultOpen} className={`group ${SURFACE_CARD_CLASS}`}>
      <summary className="flex min-h-[4.5rem] cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className={`${SURFACE_ICON_BOX_CLASS} shrink-0`}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold leading-tight">{title}</span>
          {status && <span className="mt-1 block"><StatusChip view={status} /></span>}
        </span>
        <ChevronDown size={CHEVRON_SIZE} aria-hidden="true" className="shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-[var(--line,#232835)] px-4 py-4">
        {hint && <p className="text-[15px] leading-relaxed text-[var(--muted,#a9a8bd)]">{hint}</p>}
        {children}
      </div>
    </details>
  );
}
