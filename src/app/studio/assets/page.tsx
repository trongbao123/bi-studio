import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { STUDIO_PAGE_SIZE, studioMediaAssets, studioPage, studioScriptAssets } from "@/lib/studio-command";

export const metadata: Metadata = { title: "Thư viện sản xuất" };

/** Browse the stored media and scripts of the selected channel. */
export default function StudioAssetsPage({ searchParams }: PageProps<"/studio/assets">) {
  return (
    <div className="max-w-6xl space-y-4">
      <header><h1 className="text-xl font-semibold">Kho tài nguyên</h1><p className="text-sm text-muted">Video, ảnh bìa, giọng đọc và kịch bản đã lưu.</p></header>
      <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải thư viện…</p>}>
        <AssetLibrary searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function AssetLibrary({ searchParams }: Pick<PageProps<"/studio/assets">, "searchParams">) {
  const [params, channel] = await Promise.all([searchParams, viewChannel()]);
  const scripts = params.kind === "scripts";
  const audio = params.kind === "audio";
  const page = studioPage(params.page);
  const kind = params.kind === "scripts" || params.kind === "audio" ? params.kind : "media";
  const pagePath = `/studio/assets?kind=${kind}`;
  const rows = scripts ? await studioScriptAssets(channel, page) : await studioMediaAssets(channel, page, audio ? "audio" : "video");
  return (
    <>
      <nav aria-label="Loại tài nguyên" className="flex flex-wrap gap-2 text-sm">
        <Link className={kind === "media" ? "btn-primary !px-3 !py-1.5" : "btn-secondary !px-3 !py-1.5"} aria-current={kind === "media" ? "page" : undefined} href="/studio/assets">Video & ảnh</Link>
        <Link className={audio ? "btn-primary !px-3 !py-1.5" : "btn-secondary !px-3 !py-1.5"} aria-current={audio ? "page" : undefined} href="/studio/assets?kind=audio">Âm thanh</Link>
        <Link className={scripts ? "btn-primary !px-3 !py-1.5" : "btn-secondary !px-3 !py-1.5"} aria-current={scripts ? "page" : undefined} href="/studio/assets?kind=scripts">Kịch bản</Link>
      </nav>
      {rows.length ? (
        <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/25">
          {rows.slice(0, STUDIO_PAGE_SIZE).map((asset) => (
            <li key={asset.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <Link href={`${scripts ? "/chapters" : "/videos"}/${asset.id}`} className="block truncate font-medium hover:underline">{asset.title}</Link>
                <p className="truncate text-xs text-muted">
                  <Link href={`/series/${asset.projectId}`} className="hover:underline">{asset.projectTitle}</Link>{channelName(asset.channel) !== asset.projectTitle && <> · {channelName(asset.channel)}</>}
                </p>
              </div>
              {"links" in asset ? (
                <div className="flex shrink-0 flex-wrap gap-2">
                  {asset.links.map(({ label, href }) => <a key={href} href={href} className="btn-secondary !px-2.5 !py-1.5 text-xs">{label}<span className="sr-only"> · {asset.title}</span></a>)}
                </div>
              ) : <Link href={`/chapters/${asset.id}`} className="btn-secondary !px-2.5 !py-1.5 text-xs">Đọc kịch bản</Link>}
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl border border-white/10 bg-black/25 p-5 text-sm text-muted">Trang này không có tài nguyên đã lưu.</p>}
      {(page > 1 || rows.length > STUDIO_PAGE_SIZE) && (
        <nav aria-label="Trang thư viện" className="flex items-center gap-3 text-sm">
          {page > 1 && <Link className="btn-secondary" href={`${pagePath}&page=${page - 1}`}>Trang trước</Link>}
          <span className="text-muted">Trang {page}</span>
          {rows.length > STUDIO_PAGE_SIZE && <Link className="btn-secondary" href={`${pagePath}&page=${page + 1}`}>Trang sau</Link>}
        </nav>
      )}
    </>
  );
}
