import { Clapperboard, Grid2X2, Search } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { viewChannel } from "@/lib/channel-filter";
import { studioPage } from "@/lib/studio-command";
import { videoCards } from "@/lib/studio";
import { STATUS_LABEL } from "@/lib/flow/video-status";
import { videoStatusTone } from "@/lib/studio/ops-status-tone";
import { PageHeader } from "@/components/page-header";

const PAGE_SIZE = 30;

/** Chọn bản dựng trước khi mở sơ đồ phụ thuộc và nhật ký từng bước. */
export default function ProductionPipelinePage({ searchParams }: PageProps<"/studio/pipeline">) {
  return (
    <section className="max-w-6xl space-y-4">
      <PageHeader title="Bản dựng" description="Chọn một bản dựng để xem ma trận phân cảnh hoặc dựng phim." />
      <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải danh sách bản dựng…</p>}>
        <ProductionEpisodes searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const ROW_LINK = "inline-flex shrink-0 items-center gap-1 rounded-md p-1.5 text-xs text-gold hover:bg-white/5 hover:underline sm:px-2";

async function ProductionEpisodes({ searchParams }: Pick<PageProps<"/studio/pipeline">, "searchParams">) {
  await connection();
  const { q, page } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 80) : "";
  const currentPage = studioPage(page);
  const rows = await videoCards({ channel: await viewChannel(), q: query, offset: (currentPage - 1) * PAGE_SIZE, limit: PAGE_SIZE + 1 });
  const pageHref = (number: number) => `/studio/pipeline?${new URLSearchParams({ q: query, page: String(number) })}`;
  return (
    <>
      <form className="flex gap-2" action="/studio/pipeline" role="search">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/10 px-3 text-muted focus-within:border-accent-2 sm:max-w-sm sm:flex-none sm:basis-96">
          <Search size={16} aria-hidden="true" />
          <input aria-label="Tìm theo dự án hoặc tên tập" name="q" defaultValue={query} placeholder="Tìm dự án hoặc tên tập" className="min-h-9 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none" />
        </label>
        <button type="submit" className="btn-secondary">Tìm</button>
      </form>
      {rows.length > 0 ? (
        <ul className="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/25 px-3">
          {rows.slice(0, PAGE_SIZE).map((episode) => (
            <li key={episode.id} className="flex items-center gap-3 py-2.5">
              <Link className="group min-w-0 flex-1" href={`/videos/${episode.id}`}>
                <strong className="block truncate text-sm font-medium group-hover:underline" title={episode.chapterTitle}>{episode.chapterTitle}</strong>
                <small className="block truncate text-xs text-muted">{episode.seriesTitle} · #{episode.id}</small>
              </Link>
              <span className={videoStatusTone(episode.status)}>{episode.live ?? STATUS_LABEL[episode.status][0]}</span>
              <Link href={`/studio/pipeline/${episode.id}`} aria-label={`Ma trận phân cảnh · ${episode.chapterTitle}`} title="Ma trận phân cảnh" className={ROW_LINK}><Grid2X2 size={14} aria-hidden="true" /><span className="hidden sm:inline">Ma trận</span></Link>
              <Link href={`/studio/edit/${episode.id}`} aria-label={`Xưởng dựng phim · ${episode.chapterTitle}`} title="Xưởng dựng phim" className={ROW_LINK}><Clapperboard size={14} aria-hidden="true" /><span className="hidden sm:inline">Dựng phim</span></Link>
            </li>
          ))}
        </ul>
      ) : <p role="status" className="text-sm text-muted">Không tìm thấy video trên trang này.</p>}
      <nav aria-label="Trang kết quả" className="flex gap-4 text-xs text-gold">
        {currentPage > 1 && <Link href={pageHref(currentPage - 1)} className="hover:underline">← Trang trước</Link>}
        {rows.length > PAGE_SIZE && <Link href={pageHref(currentPage + 1)} className="hover:underline">Trang sau →</Link>}
      </nav>
    </>
  );
}
