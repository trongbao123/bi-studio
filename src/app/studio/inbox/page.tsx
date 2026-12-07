import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ApprovalRow } from "@/components/crew/approval-row";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { STUDIO_PAGE_SIZE, studioApprovalQueue, studioInboxFailures, studioPage } from "@/lib/studio-command";

export const metadata: Metadata = { title: "Cần xử lý" };

export default function StudioInboxPage({ searchParams }: PageProps<"/studio/inbox">) {
  return <section className="max-w-6xl space-y-4">
    <header><h1 className="text-xl font-semibold">Cần xử lý</h1>
      <p className="text-sm text-muted">Video lỗi sản xuất hoặc đang chờ bạn quyết định.</p></header>
    <Suspense fallback={<p role="status" className="p-3 text-sm text-muted">Đang mở hộp thư…</p>}><InboxContents searchParams={searchParams} /></Suspense>
  </section>;
}

async function InboxContents({ searchParams }: Pick<PageProps<"/studio/inbox">, "searchParams">) {
  const [params, channel] = await Promise.all([searchParams, viewChannel()]);
  const approvals = params.view === "approvals";
  const page = studioPage(params.page);
  const pageHref = (number: number) => `/studio/inbox?view=${approvals ? "approvals" : "failures"}&page=${number}`;
  const filters = [{ label: "Sự cố sản xuất", active: !approvals, href: "/studio/inbox" }, { label: "Chờ quyết định", active: approvals, href: "/studio/inbox?view=approvals" }];
  const rows = approvals
    ? (await studioApprovalQueue(channel, page)).map(video => ({ type: "approval" as const, video }))
    : (await studioInboxFailures(channel, page)).map(video => ({ type: "failure" as const, video }));
  return <>
    <nav aria-label="Bộ lọc hộp thư" className="flex gap-1 border-b border-border">
      {filters.map(filter => <Link key={filter.href} href={filter.href} aria-current={filter.active ? "page" : undefined}
        className="border-b-2 border-transparent px-3 py-2 text-sm text-muted aria-[current=page]:border-cyan-300 aria-[current=page]:text-foreground">{filter.label}</Link>)}
    </nav>
    {rows.length ? <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/25">
      {rows.slice(0, STUDIO_PAGE_SIZE).map(({ type, video }) => {
        if (type === "approval") return <ApprovalRow key={video.id} video={video} context={{ projectTitle: video.projectTitle, channelLabel: channelName(video.channel), waiting: video.waiting }} />;
        const reason = video.uploadStatus === "failed" ? video.uploadError || "Lỗi đăng video" : video.error || "Lỗi sản xuất";
        return <li key={video.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
            <p className="flex items-baseline gap-2"><Link href={`/videos/${video.id}`} className="truncate font-medium hover:underline">{video.title}</Link>
              <span className="hidden shrink-0 text-xs text-muted sm:inline">{video.projectTitle} · #{video.id}</span></p>
            <p title={reason} className="line-clamp-1 break-all text-xs text-red-300">{reason}</p>
          </div>
          <Link href={`/studio/tasks?task=${video.id}#task-detail`} className="btn-secondary shrink-0 !px-3 !py-1.5 text-xs">Xem công việc</Link>
        </li>;
      })}
    </ul> : <p className="rounded-xl border border-white/10 bg-black/25 p-4 text-sm text-muted">{approvals ? "Không có bản xuất chờ quyết định trên trang này." : "Không có sự cố sản xuất trên trang này."}</p>}
    {(page > 1 || rows.length > STUDIO_PAGE_SIZE) && <nav aria-label="Trang hộp thư" className="flex items-center gap-3 text-sm">
      {page > 1 && <Link href={pageHref(page - 1)}>Trang trước</Link>}<span>Trang {page}</span>
      {rows.length > STUDIO_PAGE_SIZE && <Link href={pageHref(page + 1)}>Trang sau</Link>}
    </nav>}
  </>;
}
