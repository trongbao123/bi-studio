import { Clapperboard, Grid2X2, Search } from "lucide-react";
import "./pipeline-list.css";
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
      <form className="pipeline-search" action="/studio/pipeline" role="search">
        <label><Search size={16} aria-hidden="true" /><input aria-label="Tìm theo dự án hoặc tên tập" name="q" defaultValue={query} placeholder="Tìm dự án hoặc tên tập" /></label>
        <button type="submit" className="btn-secondary">Tìm</button>
      </form>
      {rows.length > 0 ? (
        <div className="pipeline-register">
          <div className="pipeline-columns pipeline-labels" aria-hidden="true">
            <span>Bản dựng</span><span>Trạng thái</span><span>Không gian làm việc</span>
          </div>
          <ul>
            {rows.slice(0, PAGE_SIZE).map((episode) => (
              <li key={episode.id} className="pipeline-columns pipeline-episode">
                <Link className="pipeline-title" href={`/videos/${episode.id}`}>
                  <strong>{episode.chapterTitle}</strong>
                  <small>{episode.seriesTitle} · #{episode.id}</small>
                </Link>
                <span className={`pipeline-status ${STATUS_LABEL[episode.status][1]}`}>{episode.live ?? STATUS_LABEL[episode.status][0]}</span>
                <div className="pipeline-actions">
                  <Link href={`/studio/pipeline/${episode.id}`} aria-label={`Ma trận phân cảnh · ${episode.chapterTitle}`}><Grid2X2 size={14} aria-hidden="true" />Ma trận phân cảnh</Link>
                  <Link href={`/studio/edit/${episode.id}`} aria-label={`Xưởng dựng phim · ${episode.chapterTitle}`}><Clapperboard size={14} aria-hidden="true" />Xưởng dựng phim</Link>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : <p role="status">Không tìm thấy video trên trang này.</p>}
      <nav aria-label="Trang kết quả" className="flex gap-3 text-sm">
        {currentPage > 1 && <Link href={pageHref(currentPage - 1)}>← Trang trước</Link>}
        {rows.length > PAGE_SIZE && <Link href={pageHref(currentPage + 1)}>Trang sau →</Link>}
      </nav>
    </>
  );
}
