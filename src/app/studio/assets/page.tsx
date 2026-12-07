import type { Metadata } from "next";
import { FileText, Film, Image as ImageIcon, Mic, Smartphone, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { STUDIO_PAGE_SIZE, studioMediaAssets, studioPage, studioScriptAssets } from "@/lib/studio-command";

export const metadata: Metadata = { title: "Thư viện sản xuất" };

type Kind = "media" | "audio" | "scripts";
type MediaAsset = Awaited<ReturnType<typeof studioMediaAssets>>[number];
type ScriptAsset = Awaited<ReturnType<typeof studioScriptAssets>>[number];

const KINDS: { id: Kind; label: string; href: string }[] = [
  { id: "media", label: "Video & ảnh", href: "/studio/assets" },
  { id: "audio", label: "Âm thanh", href: "/studio/assets?kind=audio" },
  { id: "scripts", label: "Kịch bản", href: "/studio/assets?kind=scripts" },
];
const FILE_ICON: Record<string, LucideIcon> = {
  "long.mp4": Film, "short.mp4": Smartphone, "thumbnail.jpg": ImageIcon, "narration.m4a": Mic, "youtube.txt": FileText,
};
const CHAPTER_STATUS: Record<string, { label: string; tone: string }> = {
  outline: { label: "Dàn ý", tone: "bg-white/10 text-zinc-300" },
  draft: { label: "Bản nháp", tone: "bg-amber-500/15 text-amber-300" },
  approved: { label: "Đã duyệt", tone: "bg-emerald-500/15 text-emerald-300" },
};
const TILE = "overflow-hidden rounded-lg border border-white/10 bg-black/25";

/** Kho tài nguyên theo loại: lưới ảnh bìa cho video, trình nghe cho âm thanh, thẻ cho kịch bản. */
export default function StudioAssetsPage({ searchParams }: PageProps<"/studio/assets">) {
  return (
    <div className="space-y-4">
      <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải thư viện…</p>}>
        <AssetLibrary searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function ProjectLine({ asset }: { asset: { projectId: number; projectTitle: string; channel: string } }) {
  return (
    <p className="truncate text-xs text-muted">
      <Link href={`/series/${asset.projectId}`} className="hover:underline">{asset.projectTitle}</Link>
      {channelName(asset.channel) !== asset.projectTitle && <> · {channelName(asset.channel)}</>}
    </p>
  );
}

function MediaTile({ asset }: { asset: MediaAsset }) {
  const cover = asset.ytThumb ?? asset.links.find(({ file }) => file === "thumbnail.jpg")?.href;
  return (
    <li className={TILE}>
      <Link href={`/videos/${asset.id}`} className="group relative block aspect-video bg-black/50">
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh bìa từ YouTube CDN hoặc asset redirect */}
        {cover ? <img src={cover} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
          : <Film size={26} className="absolute inset-0 m-auto text-white/20" aria-hidden />}
        <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 text-[11px] text-white">{asset.links.length} tệp</span>
      </Link>
      <div className="space-y-1.5 p-2.5">
        <div>
          <Link href={`/videos/${asset.id}`} className="line-clamp-2 text-sm font-medium leading-snug hover:underline" title={asset.title}>{asset.title}</Link>
          <ProjectLine asset={asset} />
        </div>
        <div className="flex flex-wrap gap-1">
          {asset.links.map(({ file, label, href }) => {
            const Icon = FILE_ICON[file] ?? FileText;
            return (
              <a key={href} href={href} title={label} className="inline-flex items-center gap-1 rounded border border-white/10 px-1.5 py-0.5 text-[11px] text-zinc-300 hover:border-gold/60 hover:text-gold">
                <Icon size={12} aria-hidden />{label}<span className="sr-only"> · {asset.title}</span>
              </a>
            );
          })}
        </div>
      </div>
    </li>
  );
}

function AudioRow({ asset }: { asset: MediaAsset }) {
  return (
    <li className="grid items-center gap-x-4 gap-y-1 px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div className="min-w-0">
        <Link href={`/videos/${asset.id}`} className="block truncate text-sm font-medium hover:underline" title={asset.title}>{asset.title}</Link>
        <ProjectLine asset={asset} />
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {asset.links.map(({ label, href }) => (
          <div key={href} className="flex min-w-0 flex-1 items-center gap-2">
            <audio controls preload="none" src={href} aria-label={`${label} · ${asset.title}`} className="h-8 min-w-0 flex-1" />
            <a href={href} download className="shrink-0 text-xs text-gold hover:underline">Tải<span className="sr-only"> {label} · {asset.title}</span></a>
          </div>
        ))}
      </div>
    </li>
  );
}

function ScriptCard({ asset }: { asset: ScriptAsset }) {
  const status = CHAPTER_STATUS[asset.status];
  return (
    <li className={`${TILE} flex flex-col gap-2 p-3`}>
      <div className="flex items-start gap-2">
        <FileText size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden />
        <Link href={`/chapters/${asset.id}`} className="line-clamp-2 flex-1 text-sm font-medium leading-snug hover:underline" title={asset.title}>{asset.title}</Link>
      </div>
      <ProjectLine asset={asset} />
      <div className="mt-auto flex items-center justify-between">
        {status && <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${status.tone}`}>{status.label}</span>}
        <Link href={`/chapters/${asset.id}`} className="text-xs text-gold hover:underline">Đọc kịch bản</Link>
      </div>
    </li>
  );
}

async function AssetLibrary({ searchParams }: Pick<PageProps<"/studio/assets">, "searchParams">) {
  const [params, channel] = await Promise.all([searchParams, viewChannel()]);
  const kind: Kind = params.kind === "scripts" || params.kind === "audio" ? params.kind : "media";
  const page = studioPage(params.page);
  const pagePath = `/studio/assets?kind=${kind}`;
  const scripts = kind === "scripts" ? await studioScriptAssets(channel, page) : [];
  const media = kind === "scripts" ? [] : await studioMediaAssets(channel, page, kind === "audio" ? "audio" : "video");
  const total = kind === "scripts" ? scripts.length : media.length;
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-xl font-semibold">Kho tài nguyên</h1><p className="text-sm text-muted">Tệp đã lưu của từng video và kịch bản từng chương.</p></div>
        <nav aria-label="Loại tài nguyên" className="flex gap-1 rounded-lg border border-white/10 bg-black/25 p-1 text-sm">
          {KINDS.map(({ id, label, href }) => (
            <Link key={id} href={href} aria-current={kind === id ? "page" : undefined}
              className={`rounded-md px-3 py-1 ${kind === id ? "bg-white/10 font-semibold" : "text-muted hover:text-zinc-200"}`}>{label}</Link>
          ))}
        </nav>
      </header>
      {!total && <p className="rounded-xl border border-white/10 bg-black/25 p-5 text-sm text-muted">Trang này không có tài nguyên đã lưu.</p>}
      {kind === "media" && total > 0 && (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {media.slice(0, STUDIO_PAGE_SIZE).map((asset) => <MediaTile key={asset.id} asset={asset} />)}
        </ul>
      )}
      {kind === "audio" && total > 0 && (
        <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/25">
          {media.slice(0, STUDIO_PAGE_SIZE).map((asset) => <AudioRow key={asset.id} asset={asset} />)}
        </ul>
      )}
      {kind === "scripts" && total > 0 && (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {scripts.slice(0, STUDIO_PAGE_SIZE).map((asset) => <ScriptCard key={asset.id} asset={asset} />)}
        </ul>
      )}
      {(page > 1 || total > STUDIO_PAGE_SIZE) && (
        <nav aria-label="Trang thư viện" className="flex items-center gap-3 text-sm">
          {page > 1 && <Link className="btn-secondary" href={`${pagePath}&page=${page - 1}`}>Trang trước</Link>}
          <span className="text-muted">Trang {page}</span>
          {total > STUDIO_PAGE_SIZE && <Link className="btn-secondary" href={`${pagePath}&page=${page + 1}`}>Trang sau</Link>}
        </nav>
      )}
    </>
  );
}
