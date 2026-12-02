import Link from "next/link";
import type { VideoWithQc } from "@/lib/crew/queries";

/** Lý do 2 nút Duyệt/Trả về bị khoá — `approveVideo`/`returnVideo` (spec §8.4) do Task 12 viết, chưa có ở task này. */
const APPROVAL_ACTIONS_TOOLTIP = "Sắp có — nút Duyệt/Trả về cần server action của Task 12.";

/** Một dòng video trong hàng Chờ duyệt (Command Center `/studio`, spec §10) — nút Duyệt/Trả về tạm khoá chờ Task 12. */
export function ApprovalRow({ video }: { video: VideoWithQc }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
      <span className="min-w-0">
        <Link href={`/videos/${video.id}`} className="font-medium hover:text-gold hover:underline">
          {video.title}
        </Link>
        <span className="ml-2 text-xs text-muted">
          {video.channel} · điểm {video.score ?? "chưa chấm được"}
        </span>
      </span>
      <span className="flex shrink-0 gap-2">
        <button type="button" disabled title={APPROVAL_ACTIONS_TOOLTIP} className="btn-primary !px-3 !py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50">
          Duyệt
        </button>
        <button type="button" disabled title={APPROVAL_ACTIONS_TOOLTIP} className="btn-secondary !px-3 !py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50">
          Trả về
        </button>
      </span>
    </li>
  );
}
