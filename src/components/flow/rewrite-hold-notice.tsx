import { Lock } from "lucide-react";

const ICON_SIZE = 20;

/** Khối chỉ đọc cho video đang bị khoá viết lại (`meta.slimRewriting`): nói rõ vì sao chưa dựng, không có nút nào. */
export function RewriteHoldNotice({ className = "" }: { className?: string }) {
  return (
    <div role="status" className={`space-y-1 rounded-xl border border-amber-400/35 bg-amber-400/[.08] p-3 ${className}`}>
      <p className="flex items-start gap-2 text-base font-semibold"><Lock size={ICON_SIZE} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" /> Đang chờ viết lại — chưa dựng</p>
      <p className="text-base text-muted">Truyện đang được viết lại nên video bị giữ. Xong truyện, video tự vào hàng dựng.</p>
    </div>
  );
}
