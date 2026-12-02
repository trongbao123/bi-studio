import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ApprovalRow } from "@/components/crew/approval-row";
import { PageHeader } from "@/components/page-header";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { STUDIO_PAGE_SIZE, studioApprovalQueue, studioPage } from "@/lib/studio-command";

export const metadata: Metadata = { title: "Duyệt xuất bản" };

/** Present unpublished video exports awaiting an owner decision. */
export default function StudioApprovalsPage({ searchParams }: PageProps<"/studio/approvals">) {
  return (
    <div className="space-y-6">
      <PageHeader title="Duyệt xuất bản" description="Xem bản xuất, điểm QC và ghi chú trước khi duyệt hoặc yêu cầu sửa." />
      <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải hàng chờ duyệt…</p>}>
        <ApprovalQueue searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ApprovalQueue({ searchParams }: Pick<PageProps<"/studio/approvals">, "searchParams">) {
  const [params, channel] = await Promise.all([searchParams, viewChannel()]);
  const page = studioPage(params.page);
  const rows = await studioApprovalQueue(channel, page);
  const queue = rows.slice(0, STUDIO_PAGE_SIZE);
  return (
    <>
      {queue.length ? (
        <ul aria-label="Bản xuất chờ quyết định" className="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/25">
          {queue.map((video) => <ApprovalRow key={video.id} video={video} context={{ projectTitle: video.projectTitle, channelLabel: channelName(video.channel), waiting: video.waiting }} />)}
        </ul>
      ) : <p className="rounded-xl border border-white/10 bg-black/25 p-5 text-sm text-muted">Trang này không có bản xuất cần duyệt.</p>}
      {(page > 1 || rows.length > STUDIO_PAGE_SIZE) && (
        <nav aria-label="Trang hàng chờ duyệt" className="flex items-center gap-3 text-sm">
          {page > 1 && <Link className="btn-secondary" href={`/studio/approvals?page=${page - 1}`}>Trang trước</Link>}
          <span className="text-muted">Trang {page}</span>
          {rows.length > STUDIO_PAGE_SIZE && <Link className="btn-secondary" href={`/studio/approvals?page=${page + 1}`}>Trang sau</Link>}
        </nav>
      )}
    </>
  );
}
