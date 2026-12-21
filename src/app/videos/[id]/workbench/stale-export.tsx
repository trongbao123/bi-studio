import Link from "next/link";
import { EDITOR_DESK_MESSAGE } from "@/lib/radio-editor/constants/export.constant";
import { videoEditorHref } from "@/lib/studio/editor-href";

/**
 * Trang báo bản xuất được chọn không còn là bản hiện tại.
 *
 * @param props - Video đang mở.
 * @returns Thông báo kèm lối mở bản xuất hiện tại.
 */
export function StaleExport({ videoId }: { videoId: number }) {
  return (
    <section className="glass space-y-3 rounded-xl p-4">
      <h1 className="text-lg font-semibold">{EDITOR_DESK_MESSAGE.staleExportTitle}</h1>
      <p className="text-base text-muted">{EDITOR_DESK_MESSAGE.staleExportHint}</p>
      <Link href={videoEditorHref({ videoId, life: true })} className="btn-secondary inline-flex">Mở bản xuất hiện tại</Link>
    </section>
  );
}
