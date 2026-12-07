import { Clapperboard, Search } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { assetUrl } from "@/lib/asset-url";
import { viewChannel } from "@/lib/channel-filter";
import { EDITOR_PAGE_SIZE, exportsForChannel } from "@/lib/crew/editor-library";
import { STATUS_LABEL } from "@/lib/flow/model";
import { coverOf } from "@/lib/studio";
import { studioPage } from "@/lib/studio-command";

const MAX_SEARCH_LENGTH = 80;
const SECONDS_PER_MINUTE = 60;

type Export = Awaited<ReturnType<typeof exportsForChannel>>[number];

function duration(seconds: number | null | undefined) {
  if (!seconds) return null;
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  return `${minutes}:${String(Math.round(seconds % SECONDS_PER_MINUTE)).padStart(2, "0")}`;
}

/** Nhãn trạng thái gọn cho thẻ: đã lên YouTube thì khoá chỉnh, còn lại theo trạng thái video. */
function stateLabel(episode: Export) {
  if (episode.youtubeVideoId) return { text: "Đã đăng", tone: "bg-emerald-500/20 text-emerald-200" };
  const label = episode.status ? STATUS_LABEL[episode.status]?.[0] : undefined;
  return label ? { text: label, tone: "bg-black/60 text-zinc-200" } : null;
}

/** Studio entry point: lưới bản xuất có ảnh bìa; bản đang có nháp timeline lên đầu. */
export default function FilmEditingLibrary({ searchParams }: PageProps<"/studio/edit">) {
  return <section className="space-y-4">
    <Suspense fallback={<p role="status">Đang tải bản dựng…</p>}><FilmExports searchParams={searchParams} /></Suspense>
  </section>;
}

function ExportCard({ episode }: { episode: Export }) {
  const cover = episode.assets ? coverOf(episode.assets) : null;
  const thumb = episode.ytThumb ?? (cover ? assetUrl(episode.id, cover.file, cover.version) : null);
  const length = duration(episode.durationSec);
  const state = stateLabel(episode);
  return (
    <li>
      <Link href={`/studio/edit/${episode.id}?asset=${episode.assetId}`} className="group block overflow-hidden rounded-lg border border-white/10 bg-black/25 transition hover:border-gold/60">
        <div className="relative aspect-video bg-black/50">
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh bìa đi qua asset redirect/YouTube CDN */}
          {thumb ? <img src={thumb} alt="" loading="lazy" decoding="async" className="size-full object-cover transition group-hover:scale-[1.02]" />
            : <Clapperboard size={28} className="absolute inset-0 m-auto text-white/20" aria-hidden />}
          {state && <span className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium ${state.tone}`}>{state.text}</span>}
          {episode.hasDraft && <span className="absolute right-1.5 top-1.5 rounded bg-violet-500/80 px-1.5 py-0.5 text-[11px] font-medium text-white">Có nháp</span>}
          {length && <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1 text-[11px] tabular-nums text-white">{length}</span>}
          <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-medium text-white opacity-0 transition group-hover:opacity-100">Mở trình dựng</span>
        </div>
        <div className="space-y-0.5 p-2.5">
          <p className="line-clamp-2 text-sm font-medium leading-snug" title={episode.title}>{episode.title}</p>
          <p className="truncate text-xs text-muted">#{episode.id} · {episode.seriesTitle} · Chương {episode.chapterNo}</p>
        </div>
      </Link>
    </li>
  );
}

async function FilmExports({ searchParams }: Pick<PageProps<"/studio/edit">, "searchParams">) {
  await connection();
  const params = await searchParams;
  const page = studioPage(params.page);
  const query = typeof params.q === "string" ? params.q.trim().slice(0, MAX_SEARCH_LENGTH) : "";
  const exports = await exportsForChannel({ channel: await viewChannel(), query, page });
  const shown = exports.slice(0, EDITOR_PAGE_SIZE);
  const drafts = shown.filter((episode) => episode.hasDraft).length;
  const nextPageHref = (number: number) => `/studio/edit?${new URLSearchParams({ q: query, page: String(number) })}`;
  return <>
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">Xưởng dựng phim</h1>
        <p className="text-sm text-muted">{shown.length} bản xuất{drafts > 0 && ` · ${drafts} đang có nháp`} · bấm thẻ để mở trình dựng.</p>
      </div>
      <form action="/studio/edit" className="flex w-full max-w-sm gap-2">
        <input name="q" aria-label="Tìm bản dựng" defaultValue={query} maxLength={MAX_SEARCH_LENGTH} placeholder="Tìm theo tập hoặc truyện" className="field min-w-0 flex-1" />
        <button type="submit" className="btn-secondary flex items-center gap-2"><Search size={15} aria-hidden />Tìm</button>
      </form>
    </header>
    {!exports.length && <p className="rounded-lg border border-border p-5 text-sm text-muted">Chưa có bản xuất phù hợp.</p>}
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
      {shown.map((episode) => <ExportCard key={episode.id} episode={episode} />)}
    </ul>
    <nav aria-label="Trang bản dựng" className="flex gap-4 text-sm">
      {page > 1 && <Link href={nextPageHref(page - 1)}>← Trang trước</Link>}
      {exports.length > EDITOR_PAGE_SIZE && <Link href={nextPageHref(page + 1)}>Trang sau →</Link>}
    </nav>
  </>;
}
