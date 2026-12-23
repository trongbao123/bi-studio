import { TriangleAlert } from "lucide-react";
import { METADATA_HOLD_GUIDE } from "@/lib/story/metadata-hold";

/**
 * Cảnh báo đứng cạnh nút duyệt/đăng khi tiêu đề/mô tả/thẻ còn lỗi kiểm định.
 * @param props - `videos.meta.metadataIssues`
 * @returns khối cảnh báo, null khi metadata đạt
 */
export function MetadataHoldNotice({ issues }: { issues: readonly string[] | null | undefined }) {
  if (!issues?.length) {
    return null;
  }

  const lines = [...new Set(issues)];

  return (
    <section role="alert" aria-label="Metadata chưa đạt" className="space-y-1.5 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-base text-amber-100">
      <h3 className="flex items-center gap-2 text-lg font-bold"><TriangleAlert className="size-5 shrink-0" aria-hidden="true" />Tiêu đề/mô tả/thẻ chưa đạt kiểm định</h3>
      <ul className="list-disc space-y-1.5 break-words pl-5 text-[15px] leading-relaxed">
        {lines.map((issue) => <li key={issue}>{issue}</li>)}
      </ul>
      <p className="text-[15px] leading-relaxed">Đăng bây giờ là đăng nguyên bản này. Có thể {METADATA_HOLD_GUIDE}.</p>
    </section>
  );
}
