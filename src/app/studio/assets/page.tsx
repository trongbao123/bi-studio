import type { Metadata } from "next";
import { FileText, Film, Image as ImageIcon, Mic, Smartphone, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { EmptyNote } from "@/components/ui/empty-note";
import { PageHeader } from "@/components/ui/page-header";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { STUDIO_PAGE_SIZE, studioMediaAssets, studioPage, studioScriptAssets } from "@/lib/studio-command";
import { listRadioClips } from "@/lib/radio-library";
import { AssetKind } from "./enums/AssetKind.enum";
import { RadioLibrary } from "./radio-library";
import { readScene } from "./radio-scenes";

const NOTE_ICON_SIZE = 18;

export const metadata: Metadata = { title: "Thư viện sản xuất" };

type MediaAsset = Awaited<ReturnType<typeof studioMediaAssets>>[number];
type ScriptAsset = Awaited<ReturnType<typeof studioScriptAssets>>[number];

/** Các tab tài nguyên và đường dẫn tương ứng. */
const KINDS: { id: AssetKind; label: string; href: string }[] = [
  { id: AssetKind.Media, label: "Video & ảnh", href: "/studio/assets" },
  { id: AssetKind.Backgrounds, label: "Nền video", href: "/studio/assets?kind=backgrounds" },
  { id: AssetKind.Audio, label: "Âm thanh", href: "/studio/assets?kind=audio" },
  { id: AssetKind.Scripts, label: "Kịch bản", href: "/studio/assets?kind=scripts" },
];
const FILE_ICON: Record<string, LucideIcon> = {
  "long.mp4": Film, "short.mp4": Smartphone, "thumbnail.jpg": ImageIcon, "narration.m4a": Mic, "youtube.txt": FileText,
};
const CHAPTER_STATUS: Record<string, { label: string; tone: ChipTone }> = {
  outline: { label: "Dàn ý", tone: "idle" },
  draft: { label: "Bản nháp", tone: "warn" },
  approved: { label: "Đã duyệt", tone: "ok" },
};
const TILE = "glass overflow-hidden rounded-2xl";
const FILE_ICON_SIZE = 14;

/** Kho tài nguyên theo loại: lưới ảnh bìa cho video, trình nghe cho âm thanh, thẻ cho kịch bản. */
export default function StudioAssetsPage({ searchParams }: PageProps<"/studio/assets">) {
  return (
    <div className="page-wrap space-y-4">
      <Suspense fallback={<p role="status" className="text-base text-muted">Đang tải thư viện…</p>}>
        <AssetLibrary searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function ProjectLine({ asset }: { asset: { projectId: number; projectTitle: string; channel: string } }) {
  return (
    <p className="truncate text-sm text-muted">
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
        <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 text-sm text-white">{asset.links.length} tệp</span>
      </Link>
      <div className="space-y-2 p-3">
        <div>
          <Link href={`/videos/${asset.id}`} className="line-clamp-2 text-base font-medium leading-snug hover:underline" title={asset.title}>{asset.title}</Link>
          <ProjectLine asset={asset} />
        </div>
        <div className="flex flex-wrap gap-1">
          {asset.links.map(({ file, label, href }) => {
            const Icon = FILE_ICON[file] ?? FileText;
            return (
              <a key={href} href={href} title={label} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/15 px-2.5 text-sm text-zinc-200 hover:border-gold/60 hover:text-gold">
                <Icon size={FILE_ICON_SIZE} aria-hidden />{label}<span className="sr-only"> · {asset.title}</span>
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
    <li className="grid items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div className="min-w-0">
        <Link href={`/videos/${asset.id}`} className="block truncate text-base font-medium hover:underline" title={asset.title}>{asset.title}</Link>
        <ProjectLine asset={asset} />
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {asset.links.map(({ label, href }) => (
          <div key={href} className="flex min-w-0 flex-1 items-center gap-2">
            <audio controls preload="none" src={href} aria-label={`${label} · ${asset.title}`} className="h-12 min-w-0 flex-1" />
            <a href={href} download className="inline-flex min-h-11 shrink-0 items-center text-base text-gold hover:underline">Tải<span className="sr-only"> {label} · {asset.title}</span></a>
          </div>
        ))}
      </div>
    </li>
  );
}

function ScriptCard({ asset }: { asset: ScriptAsset }) {
  const status = CHAPTER_STATUS[asset.status];
  return (
    <li className={`${TILE} flex flex-col gap-2 p-4`}>
      <div className="flex items-start gap-2">
        <FileText size={NOTE_ICON_SIZE} className="mt-0.5 shrink-0 text-muted" aria-hidden />
        <Link href={`/chapters/${asset.id}`} className="line-clamp-2 flex-1 text-base font-medium leading-snug hover:underline" title={asset.title}>{asset.title}</Link>
      </div>
      <ProjectLine asset={asset} />
      <div className="mt-auto flex items-center justify-between gap-2">
        {status && <Chip tone={status.tone}>{status.label}</Chip>}
        <Link href={`/chapters/${asset.id}`} className="inline-flex min-h-11 items-center text-base text-gold hover:underline">Đọc kịch bản</Link>
      </div>
    </li>
  );
}

async function AssetLibrary({ searchParams }: Pick<PageProps<"/studio/assets">, "searchParams">) {
  const [params, channel] = await Promise.all([searchParams, viewChannel()]);
  const kind = KINDS.find((tab) => tab.id === params.kind)?.id ?? AssetKind.Media;
  const page = studioPage(params.page);
  const pagePath = `/studio/assets?kind=${kind}`;
  const scripts = kind === AssetKind.Scripts ? await studioScriptAssets(channel, page) : [];
  const mediaKind = kind === AssetKind.Audio ? AssetKind.Audio : "video";
  const showsMedia = kind === AssetKind.Media || kind === AssetKind.Audio;
  const media = showsMedia ? await studioMediaAssets(channel, page, mediaKind) : [];
  const scene = readScene(params.scene);
  const backgrounds = kind === AssetKind.Backgrounds ? await listRadioClips(scene) : [];
  const total = kind === AssetKind.Scripts ? scripts.length : media.length;
  const library = (
    <>
      <PageHeader title="Thư viện sản xuất" backHref="/studio" />
      <nav aria-label="Loại tài nguyên" className="grid grid-cols-2 gap-1 sm:grid-cols-4 rounded-2xl bg-white/[.05] p-1 text-base">
        {KINDS.map(({ id, label, href }) => (
          <Link key={id} href={href} aria-current={kind === id ? "page" : undefined}
            className={`grid min-h-12 place-items-center rounded-xl px-2 text-center ${kind === id ? "bg-white/15 font-semibold" : "text-muted hover:text-zinc-200"}`}>{label}</Link>
        ))}
      </nav>
      {kind === AssetKind.Backgrounds && <RadioLibrary scene={scene} clips={backgrounds} />}
      {kind !== AssetKind.Backgrounds && !total && <EmptyNote title="Chưa có tài nguyên nào ở mục này" hint="Tệp xuất hiện sau khi video được dựng xong." />}
      {kind === AssetKind.Media && total > 0 && (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {media.slice(0, STUDIO_PAGE_SIZE).map((asset) => <MediaTile key={asset.id} asset={asset} />)}
        </ul>
      )}
      {kind === AssetKind.Audio && total > 0 && (
        <ul className="glass divide-y divide-white/10 rounded-2xl">
          {media.slice(0, STUDIO_PAGE_SIZE).map((asset) => <AudioRow key={asset.id} asset={asset} />)}
        </ul>
      )}
      {kind === AssetKind.Scripts && total > 0 && (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {scripts.slice(0, STUDIO_PAGE_SIZE).map((asset) => <ScriptCard key={asset.id} asset={asset} />)}
        </ul>
      )}
      {kind !== AssetKind.Backgrounds && (page > 1 || total > STUDIO_PAGE_SIZE) && (
        <nav aria-label="Trang thư viện" className="flex items-center justify-center gap-3 text-base">
          {page > 1 && <Link className="btn-secondary inline-flex min-h-12 items-center !text-base" href={`${pagePath}&page=${page - 1}`}>Trang trước</Link>}
          <span className="text-muted">Trang {page}</span>
          {total > STUDIO_PAGE_SIZE && <Link className="btn-secondary inline-flex min-h-12 items-center !text-base" href={`${pagePath}&page=${page + 1}`}>Trang sau</Link>}
        </nav>
      )}
    </>
  );

  return library;
}
