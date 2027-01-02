"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { confirmMetadataPublish } from "@/lib/story/metadata-hold";
import type { EditorPublishKind } from "@/lib/radio-editor/desk-policy";
import { queueRadioExport } from "../edit/export-action";
import { reviewRadioExport } from "../edit/publish-action";
import { useOwnerActions } from "../owner-actions";
import { ACTION_FAILED_MESSAGE } from "./constants/workbench.constant";
import type { WorkbenchEditorBundle } from "./load-workbench";
import type { PrimaryHandlers } from "./primary-handler";

/** Nguồn dữ liệu của các việc ở thanh trên. */
export interface WorkbenchActionsSource {
  /** Video. */
  videoId: number;
  /** Bản xuất đang duyệt, null khi chưa có. */
  assetId: number | null;
  /** Id ảnh bìa đang xem, null khi video chưa có bìa hoặc màn không hiện bìa. */
  thumbnailId: number | null;
  /** Dữ liệu biên tập Chuyện đời, null với kênh khác. */
  editor: WorkbenchEditorBundle | null;
  /** Lỗi metadata còn lại; có thì Duyệt/Đăng phải được xác nhận. */
  metadataIssues?: readonly string[] | null;
}

/** Thông báo kết quả gần nhất của một việc. */
interface ActionNotice {
  /** Lỗi, null khi không lỗi. */
  error: string | null;
  /** Thông báo thành công, null khi không có. */
  ok: string | null;
}

/** Chưa có thông báo nào. */
const NO_NOTICE: ActionNotice = { error: null, ok: null };

/** Lời báo khi xếp hàng xuất video thành công. */
const EXPORT_QUEUED_MESSAGE = "Đã xếp hàng xuất video.";

/**
 * Các việc của thanh trên: xuất video, duyệt/đăng đúng bản đang xem, việc của hộp Việc.
 *
 * @remarks
 * Mọi việc ghi đi qua đúng server action cũ; hook chỉ gom trạng thái bận và thông báo để thanh trên và dải trạng thái dùng chung.
 *
 * @param source - Video, bản xuất và dữ liệu biên tập.
 * @returns Việc cho từng loại nút chính, cờ bận và thông báo gần nhất.
 */
export function useWorkbenchActions({ videoId, assetId, thumbnailId, editor, metadataIssues }: WorkbenchActionsSource) {
  const router = useRouter();
  const owner = useOwnerActions({ videoId, assetId, thumbnailId, metadataIssues });
  const [isPending, startTransition] = useTransition();
  const [notice, setNotice] = useState<ActionNotice>(NO_NOTICE);

  const runEditorAction = (action: () => Promise<ActionState | { ok: true; message: string } | { ok: false; message: string }>) => startTransition(async () => {
    setNotice(NO_NOTICE);
    try {
      const outcome = await action();
      setNotice(noticeOf(outcome));
      router.refresh();
    } catch {
      setNotice({ error: ACTION_FAILED_MESSAGE, ok: null });
    }
  });

  const exportVideo = () => {
    if (editor) runEditorAction(() => queueRadioExport({ videoId, revision: editor.history.revision }));
  };
  const review = (kind: EditorPublishKind) => {
    if (!editor || editor.desk.assetId === null) return;

    if (!confirmMetadataPublish(metadataIssues, (message) => window.confirm(message))) return;

    const reviewedAssetId = editor.desk.assetId;
    const thumbnailAssetId = editor.assets["thumbnail.jpg"];
    runEditorAction(() => reviewRadioExport({ videoId, assetId: reviewedAssetId, thumbnailAssetId, kind }));
  };
  const handlers: PrimaryHandlers = { exportVideo, review, owner: owner.handlers };
  const error = firstMessage(notice.error, owner.result.error);
  const ok = firstMessage(notice.ok, owner.result.ok);

  return { handlers, isBusy: isPending || owner.isPending, error, ok };
}

/**
 * Lấy thông báo đầu tiên có chữ: việc của thanh trên thắng việc của hộp Việc.
 *
 * @param first - Thông báo ưu tiên.
 * @param second - Thông báo thay thế.
 * @returns Thông báo đầu tiên không rỗng, null khi cả hai đều trống.
 */
function firstMessage(first: string | null | undefined, second: string | null | undefined): string | null {
  return first || second || null;
}

/**
 * Đổi kết quả của một việc thành thông báo.
 *
 * @param outcome - Kết quả của server action: `ActionState` hoặc `{ ok, message }`.
 * @returns Thông báo lỗi hoặc thành công.
 */
function noticeOf(outcome: ActionState | { ok: boolean; message: string }): ActionNotice {
  if ("message" in outcome) return outcome.ok ? { error: null, ok: EXPORT_QUEUED_MESSAGE } : { error: outcome.message, ok: null };

  return { error: outcome.error ?? null, ok: outcome.ok ?? null };
}
