"use client";

import { DISCARD_CONSEQUENCE, DISCARD_DEFAULT_NOTE } from "@/lib/football/constants/review.constant";

interface FootballDiscardConfirmProps {
  pending: boolean;
  onConfirm: (note: string) => void;
  onCancel: () => void;
}

/**
 * Nói rõ hậu quả rồi mới cho bỏ; ghi chú không bắt buộc.
 * @param props - trạng thái gửi và hai lựa chọn
 * @returns khối xác nhận
 */
export function FootballDiscardConfirm({ pending, onConfirm, onCancel }: FootballDiscardConfirmProps) {
  const submit = (form: FormData) => {
    const typed = String(form.get("note") ?? "").trim();
    const note = typed || DISCARD_DEFAULT_NOTE;

    onConfirm(note);
  };

  return (
    <form action={submit} className="w-full space-y-2 rounded-xl border border-danger/40 bg-danger/10 p-3">
      <p className="text-sm">{DISCARD_CONSEQUENCE}</p>
      <input type="text" name="note" aria-label="Ghi chú khi bỏ" placeholder="Ghi chú (không bắt buộc)" disabled={pending} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className="btn-secondary min-h-11 !border-danger !px-3 text-sm">Xác nhận bỏ</button>
        <button type="button" disabled={pending} onClick={onCancel} className="btn-secondary min-h-11 !px-3 text-sm">Thôi</button>
      </div>
    </form>
  );
}
