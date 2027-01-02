import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import { rerenderAction, retryPublishAction, type ActionState } from "@/app/actions";
import { approveVideo } from "@/app/studio/actions";
import { confirmMetadataPublish } from "@/lib/story/metadata-hold";
import { OwnerActionKind } from "./enums/OwnerActionKind.enum";
import { webTextFallbackAction } from "./web-text-actions";

/** Hỏi lại trước khi dựng lại, vì việc này xếp hàng dựng từ đầu. */
const CONFIRM_RERENDER = "Dựng lại video này?";

/** Chạy một việc của chủ kênh và giữ kết quả của nó. */
export type RunOwnerAction = (action: () => Promise<ActionState>) => void;

/** Nguồn dựng bộ xử lý nút của hộp Việc. */
export interface OwnerHandlersSource {
  /** Video. */
  videoId: number;
  /** Bản xuất đang duyệt (long.mp4), null khi chưa có. */
  assetId: number | null;
  /** Id ảnh bìa chủ kênh đang xem, null khi video chưa có bìa hoặc màn không hiện bìa. */
  thumbnailId: number | null;
  /** Chạy một việc của chủ kênh. */
  run: RunOwnerAction;
  /** Hỏi xác nhận; mặc định của trình duyệt là `window.confirm`. */
  confirm: (message: string) => boolean;
  /** Lỗi metadata còn lại; có thì Duyệt/Đăng lại phải được xác nhận. */
  metadataIssues?: readonly string[] | null;
}

/**
 * Dựng việc làm cho từng loại nút của hộp Việc.
 *
 * @param source - Video, bản xuất, hàm chạy việc và hộp xác nhận.
 * @returns Việc theo loại nút; Dựng lại chỉ chạy khi chủ kênh xác nhận, nút liên kết không chạy việc nào.
 */
export function buildOwnerHandlers({ videoId, assetId, thumbnailId, run, confirm, metadataIssues }: OwnerHandlersSource): Record<OwnerActionKind, () => void> {
  const publish = (action: () => Promise<ActionState>) => {
    if (confirmMetadataPublish(metadataIssues, confirm)) run(action);
  };
  const handlers: Record<OwnerActionKind, () => void> = {
    [OwnerActionKind.Approve]: () => publish(() => approveVideo({ videoId, reviewedAssetId: assetId, reviewedThumbnailId: thumbnailId })),
    [OwnerActionKind.Rerender]: () => {
      if (confirm(CONFIRM_RERENDER)) run(() => rerenderAction(videoId));
    },
    [OwnerActionKind.Republish]: () => publish(() => retryPublishAction(videoId)),
    [OwnerActionKind.CliText]: () => run(() => webTextFallbackAction(videoId)),
    [OwnerActionKind.Link]: () => undefined,
  };

  return handlers;
}

/** Video và bản đang xem mà các việc của chủ kênh tác động vào. */
export type OwnerActionsSource = Pick<OwnerHandlersSource, "videoId" | "assetId" | "thumbnailId" | "metadataIssues">;

/**
 * Việc của hộp Việc dùng chung cho hộp Việc và thanh trên của xưởng.
 *
 * @param source - Video, bản xuất, ảnh bìa đang xem và lỗi metadata còn lại.
 * @returns Hàm chạy việc, việc theo loại nút, cờ đang chạy và kết quả gần nhất; làm mới trang khi thành công.
 */
export function useOwnerActions({ videoId, assetId, thumbnailId, metadataIssues }: OwnerActionsSource) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionState>({});

  const run: RunOwnerAction = useCallback((action) => startTransition(async () => {
    const next = await action();
    setResult(next);
    if (next.ok) router.refresh();
  }), [router]);
  const handlers = useMemo(() => buildOwnerHandlers({ videoId, assetId, thumbnailId, run, confirm: (message) => window.confirm(message), metadataIssues }), [videoId, assetId, thumbnailId, run, metadataIssues]);

  return { run, handlers, isPending, result };
}
