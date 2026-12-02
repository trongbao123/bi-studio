import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { viewChannel } from "@/lib/channel-filter";
import { studioPage } from "@/lib/studio-command";
import { videoCards } from "@/lib/studio";
import { STATUS_LABEL } from "@/lib/flow/video-status";

const PAGE_SIZE = 30;

/** Chọn bản dựng trước khi mở sơ đồ phụ thuộc và nhật ký từng bước. */
export default function ProductionPipelinePage({ searchParams }: PageProps<"/studio/pipeline">) {
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold">Dây chuyền sản xuất</h1>
      <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải danh sách bản dựng…</p>}>
        <ProductionEpisodes searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function ProductionEpisodes({ searchParams }: Pick<PageProps<"/studio/pipeline">, "searchParams">) {
  await connection();
  const { q, page } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 80) : "";
  const currentPage = studioPage(page);
  const rows = await videoCards({ channel: await viewChannel(), q: query, offset: (currentPage - 1) * PAGE_SIZE, limit: PAGE_SIZE + 1 });
  const pageHref = (number: number) => `/studio/pipeline?${new URLSearchParams({ q: query, page: String(number) })}`;
  return (
    <>
      <form className="flex gap-2" action="/studio/pipeline">
        <input aria-label="Tìm theo dự án hoặc tên tập" className="field max-w-md" name="q" defaultValue={query} placeholder="Tìm dự án hoặc tên tập" />
        <button className="btn-secondary">Tìm</button>
      </form>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {rows.slice(0, PAGE_SIZE).map((episode) => (
          <li key={episode.id} className="flex flex-wrap items-center justify-between gap-2 pr-3"><Link href={`/videos/${episode.id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-white/5">
            <span><small className="block text-muted">{episode.seriesTitle} · #{episode.id}</small>{episode.chapterTitle}</span>
            <span className="text-sm">{episode.live ?? STATUS_LABEL[episode.status][0]} →</span>
          </Link><div className="flex gap-3 px-3 pb-2 text-sm text-cyan-300"><Link href={`/studio/pipeline/${episode.id}`}>Ma trận phân cảnh</Link><Link href={`/studio/edit/${episode.id}`}>Xưởng dựng phim</Link></div></li>
        ))}
      </ul>
      {rows.length === 0 && <p>Không tìm thấy video trên trang này.</p>}
      <nav aria-label="Trang kết quả" className="flex gap-3 text-sm">
        {currentPage > 1 && <Link href={pageHref(currentPage - 1)}>← Trang trước</Link>}
        {rows.length > PAGE_SIZE && <Link href={pageHref(currentPage + 1)}>Trang sau →</Link>}
      </nav>
    </>
  );
}
