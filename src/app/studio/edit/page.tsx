import { Clapperboard, Film, Search } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { viewChannel } from "@/lib/channel-filter";
import { EDITOR_PAGE_SIZE, exportsForChannel } from "@/lib/crew/editor-library";
import { studioPage } from "@/lib/studio-command";

const MAX_SEARCH_LENGTH = 80;

/** Studio entry point for opening a recorded cut in the film editing workspace. */
export default function FilmEditingLibrary({ searchParams }: PageProps<"/studio/edit">) {
  return <section className="space-y-4">
    <header className="flex items-center gap-3 border-b border-border pb-4">
      <Clapperboard className="text-accent-2" aria-hidden /><h1 className="text-xl font-semibold">Xưởng dựng phim</h1>
    </header>
    <Suspense fallback={<p role="status">Đang tải bản dựng…</p>}><FilmExports searchParams={searchParams} /></Suspense>
  </section>;
}

async function FilmExports({ searchParams }: Pick<PageProps<"/studio/edit">, "searchParams">) {
  await connection();
  const params = await searchParams;
  const page = studioPage(params.page);
  const query = typeof params.q === "string" ? params.q.trim().slice(0, MAX_SEARCH_LENGTH) : "";
  const exports = await exportsForChannel({ channel: await viewChannel(), query, page });
  const nextPageHref = (number: number) => `/studio/edit?${new URLSearchParams({ q: query, page: String(number) })}`;
  return <>
    <form action="/studio/edit" className="flex max-w-xl gap-2">
      <input name="q" aria-label="Tìm bản dựng" defaultValue={query} maxLength={MAX_SEARCH_LENGTH} placeholder="Tìm theo tập hoặc dự án" className="field min-w-0 flex-1" />
      <button type="submit" className="btn-secondary flex items-center gap-2"><Search size={15} aria-hidden />Tìm</button>
    </form>
    {!exports.length && <p className="rounded-lg border border-border p-5 text-sm text-muted">Chưa có bản xuất phù hợp.</p>}
    <ul className="divide-y divide-border rounded-lg bg-surface-1">
      {exports.slice(0, EDITOR_PAGE_SIZE).map(episode => <li key={episode.id}>
        <Link href={`/studio/edit/${episode.id}?asset=${episode.assetId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-white/5">
          <Film size={20} className="shrink-0 text-accent-2" aria-hidden />
          <span className="min-w-0 flex-1"><span className="block truncate font-medium">{episode.title}</span>
            <small className="text-muted">{episode.seriesTitle} · Chương {episode.chapterNo}</small></span>
          <span className="hidden text-xs tabular-nums text-muted sm:inline">Bản xuất #{episode.assetId}</span>
          <span className="text-sm text-cyan-300">Mở ↗</span>
        </Link>
      </li>)}
    </ul>
    <nav aria-label="Trang bản dựng" className="flex gap-4 text-sm">
      {page > 1 && <Link href={nextPageHref(page - 1)}>← Trang trước</Link>}
      {exports.length > EDITOR_PAGE_SIZE && <Link href={nextPageHref(page + 1)}>Trang sau →</Link>}
    </nav>
  </>;
}
