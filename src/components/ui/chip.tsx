import type { ReactNode } from "react";

export type ChipTone = "ok" | "warn" | "bad" | "idle" | "run";

const CHIP_CLASS: Record<ChipTone, string> = {
  ok: "chip-ok",
  warn: "chip-warn",
  bad: "chip-bad",
  idle: "chip-idle",
  run: "chip-run",
};

/** Nhãn trạng thái màu + chữ (xanh = ổn, vàng = chờ, đỏ = lỗi, xám = bỏ qua); không bao giờ chỉ có màu. */
export function Chip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return <span className={`chip ${CHIP_CLASS[tone]} shrink-0 whitespace-nowrap !text-sm`}>{children}</span>;
}
