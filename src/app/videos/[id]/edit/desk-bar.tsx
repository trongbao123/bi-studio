"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckCheck, Download, Send } from "lucide-react";
import { EDITOR_BLOCK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { EditorPublishKind, type EditorPublishDecision } from "@/lib/radio-editor/desk-policy";
import type { ActionState } from "@/app/actions";
import { reviewRadioExport } from "./publish-action";

/** Nháp ở màn cũ chưa áp dụng, chỉ để báo. */
export interface LegacyDraftNotice {
  /** Số thao tác còn trong nháp. */
  ops: number;
  /** Lối vào màn cũ để xử lý nháp. */
  href: string;
}

/** Dữ liệu thanh tải về và duyệt/đăng do trang tính sau khi xác thực. */
export interface RadioDesk {
  /** Video đang chỉnh. */
  videoId: number;
  /** Bản dài đang xem, null khi chưa có bản xuất. */
  assetId: number | null;
  /** Đường tải bản dài, null khi chưa có bản xuất. */
  downloadUrl: string | null;
  /** Việc chủ kênh làm được với bản đang xem. */
  decision: EditorPublishDecision;
  /** Nháp màn cũ còn hiệu lực. */
  legacyDraft: LegacyDraftNotice | null;
}

/** Nhãn nút theo việc được phép. */
const ACTION_LABEL: Record<EditorPublishKind, string> = {
  [EditorPublishKind.Approve]: "Duyệt và đăng",
  [EditorPublishKind.Publish]: "Đăng bản đã dựng",
};

/** Lời nhắn khi lệnh duyệt/đăng chạy lỗi ngoài dự kiến. */
const FAILED_MESSAGE = "Thao tác chưa hoàn tất. Hãy tải lại rồi thử lại.";

/** Cỡ biểu tượng trên nút của thanh. */
const ICON_SIZE = 15;

/** Lời nhắn từ kết quả action: lỗi trước, rồi thông báo thành công. */
function outcomeMessage({ error, ok }: ActionState): string {
  return error ?? ok ?? "";
}

/** Gọi action duyệt/đăng cho đúng bản đang xem và giữ thông báo kết quả. */
function useExportReview({ videoId, assetId, decision }: RadioDesk) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, startTransition] = useTransition();
  const kind = decision.kind;

  function review() {
    if (kind === null || assetId === null) return;

    startTransition(async () => {
      setMessage("");
      try {
        const outcome = await reviewRadioExport({ videoId, assetId, kind });
        setMessage(outcomeMessage(outcome));
        router.refresh();
      } catch {
        setMessage(FAILED_MESSAGE);
      }
    });
  }

  return { message, busy, review };
}

/** Tải về, duyệt/đăng đúng bản đang xem và báo nháp cũ; không tự đăng. */
export function RadioDeskBar({ desk }: { desk: RadioDesk }) {
  const { message, busy, review } = useExportReview(desk);
  const { decision, downloadUrl, legacyDraft } = desk;
  const kind = decision.kind;

  return (
    <div className="ve-desk">
      {legacyDraft && (
        <p className="ve-status" role="status">
          Có nháp ở màn cũ, chưa áp dụng ({legacyDraft.ops} thao tác). <Link href={legacyDraft.href}>Mở màn cũ</Link> để dựng lại hoặc hoàn tác.
        </p>
      )}
      <div className="ve-desk-actions">
        {downloadUrl && (
          <a className="ve-desk-button" href={downloadUrl} download="long.mp4">
            <Download size={ICON_SIZE} /> Tải về bản dài
          </a>
        )}
        <button type="button" className="ve-desk-button" disabled={kind === null || busy} onClick={review}>
          {kind === EditorPublishKind.Approve ? <CheckCheck size={ICON_SIZE} /> : <Send size={ICON_SIZE} />}
          {ACTION_LABEL[kind ?? EditorPublishKind.Publish]}
        </button>
        {decision.block && <span className="ve-desk-note">{EDITOR_BLOCK_MESSAGE[decision.block]}</span>}
        {message && <span className="ve-desk-note" role="status">{message}</span>}
      </div>
    </div>
  );
}
