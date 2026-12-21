"use client";

import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import type { ActionState } from "@/app/actions";
import { ChapterMenuItem } from "@/lib/story/enums/ChapterMenuItem.enum";
import { useChapterNav } from "./chapter-nav";

/** Kích thước biểu tượng ba chấm. */
const ICON_SIZE = 16;

/** Đầu vào menu ba chấm. */
interface ChapterMenuProps {
  /** Các mục hiện theo thứ tự. */
  items: ChapterMenuItem[];
  /** Mã truyện, đích của Bảng chương. */
  seriesId: number;
  /** Video chính của chương, null khi chưa có. */
  videoId: number | null;
  /** Hành động bỏ duyệt đã gắn sẵn mã chương. */
  unapprove: (state: ActionState, form: FormData) => Promise<ActionState>;
}

/**
 * Menu ba chấm của thanh trên: Bỏ duyệt, Sửa chữ, Bảng chương, Xem tiến trình video.
 * @param props - Các mục, mã truyện, video và hành động bỏ duyệt.
 * @returns Menu dạng details, không cần JavaScript để mở.
 */
export function ChapterMenu({ items, seriesId, videoId, unapprove }: ChapterMenuProps) {
  const nav = useChapterNav();

  return (
    <details className="ch-menu">
      <summary className="ch-btn icon ghost" aria-label="Thêm hành động" title="Thêm hành động"><MoreHorizontal size={ICON_SIZE} aria-hidden="true" /></summary>
      <div className="ch-menu-list" role="menu">
        {items.includes(ChapterMenuItem.Unapprove) && (
          <ActionForm action={unapprove} submitLabel="Bỏ duyệt" variant="secondary" buttonClassName="!border-0 !justify-start !w-full" />
        )}
        {items.includes(ChapterMenuItem.EditText) && <button type="button" role="menuitem" onClick={() => nav.setEditing(true)}>Sửa chữ</button>}
        {items.includes(ChapterMenuItem.SeriesBoard) && <Link role="menuitem" href={`/series/${seriesId}`}>Bảng chương</Link>}
        {items.includes(ChapterMenuItem.VideoProgress) && videoId !== null && <Link role="menuitem" href={`/videos/${videoId}`}>Xem tiến trình video</Link>}
      </div>
    </details>
  );
}
