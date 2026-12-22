import type { EditorPublishKind } from "@/lib/radio-editor/desk-policy";
import { OwnerActionKind } from "../enums/OwnerActionKind.enum";
import { PrimaryActionKind } from "./enums/PrimaryActionKind.enum";
import type { PrimaryAction } from "./primary-action";

/** Các việc mà nút chính có thể kích hoạt. */
export interface PrimaryHandlers {
  /** Xếp hàng xuất video. */
  exportVideo: () => void;
  /** Duyệt hoặc đăng đúng bản đang xem. */
  review: (kind: EditorPublishKind) => void;
  /** Việc theo loại nút của hộp Việc. */
  owner: Record<OwnerActionKind, () => void>;
}

/**
 * Chọn việc chạy khi bấm nút chính.
 *
 * @param action - Nút chính đã chọn.
 * @param handlers - Các việc có thể chạy.
 * @returns Việc cần chạy; null khi không có nút, nút đang khoá, nút là liên kết hoặc chưa có việc duyệt được phép.
 */
export function resolvePrimaryHandler(action: PrimaryAction, handlers: PrimaryHandlers): (() => void) | null {
  if (action.lockedReason !== null) return null;
  if (action.kind === PrimaryActionKind.Export) return handlers.exportVideo;
  if (action.kind === PrimaryActionKind.Review) return reviewHandler(action, handlers);
  if (action.kind === PrimaryActionKind.Owner) return ownerHandler(action, handlers);

  return null;
}

/**
 * Việc duyệt/đăng của nút Review.
 *
 * @param action - Nút chính loại Review.
 * @param handlers - Các việc có thể chạy.
 * @returns Việc gọi `review` với đúng việc được phép, null khi chưa có.
 */
function reviewHandler({ reviewKind }: PrimaryAction, handlers: PrimaryHandlers): (() => void) | null {
  if (reviewKind === null) return null;

  return () => handlers.review(reviewKind);
}

/**
 * Việc của nút Owner theo loại nút của hộp Việc.
 *
 * @param action - Nút chính loại Owner.
 * @param handlers - Các việc có thể chạy.
 * @returns Việc theo loại nút; null với nút liên kết.
 */
function ownerHandler({ ownerButton }: PrimaryAction, handlers: PrimaryHandlers): (() => void) | null {
  if (ownerButton === null || ownerButton.kind === OwnerActionKind.Link) return null;

  return handlers.owner[ownerButton.kind];
}
