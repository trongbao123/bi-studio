"use client";

import { useState, useTransition } from "react";
import { setQuotaAlertPrefAction } from "./quota-alert-action";

/** Thuộc tính công tắc thông báo sắp cạn. */
interface QuotaAlertToggleProps {
  /** Giá trị đang lưu. */
  initialEnabled: boolean;
}

/** Chữ giải thích dưới tên công tắc. */
const TOGGLE_HINT = "Báo một lần mỗi ngày khi GPU, vidIQ, vẽ ảnh hay Claude đã dùng từ 90% hạn mức.";

/** Nền, viền và bo góc của hàng, dùng biến token chung có giá trị dự phòng. */
const ROW_CLASS = "flex min-h-14 items-center justify-between gap-4 rounded-[var(--r-card,16px)] border border-[var(--line,#232835)] bg-[var(--panel,#12151c)] px-5 py-3";

/**
 * Công tắc "Báo khi hạn mức sắp cạn": mặc định tắt, lưu ngay khi bấm.
 * @param props - giá trị đang lưu
 * @returns hàng công tắc
 */
export function QuotaAlertToggle({ initialEnabled }: QuotaAlertToggleProps) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  /** Đổi công tắc: cập nhật ngay, hoàn lại khi máy chủ từ chối. */
  function toggle() {
    const next = !enabled;
    setEnabled(next);
    startTransition(async () => {
      const result = await setQuotaAlertPrefAction(next);
      if (result.error) {
        setEnabled(!next);
      }

      setMessage(result.error || result.ok || "");
    });
  }

  const trackClass = enabled ? "bg-[var(--accent,#7c5cff)]" : "bg-[var(--track,#262b3a)]";
  const knobClass = enabled ? "translate-x-5" : "translate-x-0";

  return (
    <div className={ROW_CLASS}>
      <div className="min-w-0">
        <p className="text-[15px] font-bold">Báo khi hạn mức sắp cạn</p>
        <p className="text-[13.5px] text-[var(--muted,#a9a8bd)]">{TOGGLE_HINT}</p>
        <p role="status" className="text-[13.5px] text-[var(--muted,#a9a8bd)]">{message}</p>
      </div>
      <button type="button" role="switch" aria-checked={enabled} aria-label="Báo khi hạn mức sắp cạn" disabled={isPending} onClick={toggle} className={`relative h-6 w-11 shrink-0 rounded-full ${trackClass}`}>
        <span className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-[var(--fg,#eceaf6)] transition-transform ${knobClass}`} />
      </button>
    </div>
  );
}
