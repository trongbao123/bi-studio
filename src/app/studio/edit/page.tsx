import { Clapperboard, Search } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { EmptyNote } from "@/components/ui/empty-note";
import { BUTTON_CLASS, FIELD_CLASS } from "@/components/ui/field-classes";
import { PageHeader } from "@/components/ui/page-header";
import { assetUrl } from "@/lib/asset-url";
import { viewChannel } from "@/lib/channel-filter";
import { EDITOR_PAGE_SIZE, exportsForChannel } from "@/lib/crew/editor-library";
import { STATUS_LABEL } from "@/lib/flow/model";
import { coverOf } from "@/lib/studio";
import { studioPage } from "@/lib/studio-command";
import { isLifeStory } from "@/lib/story/life";
import { videoEditorHref } from "@/lib/studio/editor-href";

const MAX_SEARCH_LENGTH = 80;
const SECONDS_PER_MINUTE = 60;
const SEARCH_ICON_SIZE = 18;

type Export = Awaited<ReturnType<typeof exportsForChannel>>[number];

function duration(seconds: number | null | undefined) {
  if (!seconds) return null;
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  return `${minutes}:${String(Math.round(seconds % SECONDS_PER_MINUTE)).padStart(2, "0")}`;
}

/** Nhãn trạng thái gọn cho thẻ: đã lên YouTube thì khoá chỉnh, còn lại theo trạng thái video. */
function stateLabel(episode: Export): { text: string; tone: ChipTone } | null {
  if (episode.youtubeVideoId) return { text: "Đã đăng", tone: "ok" };
  const label = episode.status ? STATUS_LABEL[episode.status]?.[0] : undefined;
  return label ? { text: label, tone: "idle" } : null;
}

/** Studio entry point: lưới bản xuất có ảnh bìa; bản đang có nháp timeline lên đầu. */
export default function FilmEditingLibrary({ searchParams }: PageProps<"/studio/edit">) {
  return <section className="page-wrap space-y-4">
    <Suspense fallback={<p role="status" className="text-base text-muted">Đang tải bản dựng…</p>}><FilmExports searchParams={searchParams} /></Suspense>
  </section>;
}

function ExportCard({ episode }: { episode: Export }) {
  const cover = episode.assets ? coverOf(episode.assets) : null;
  const thumb = episode.ytThumb ?? (cover ? assetUrl(episode.id, cover.file, cover.version) : null);
  const length = duration(episode.durationSec);
  const state = stateLabel(episode);
  const href = videoEditorHref({ videoId: episode.id, life: isLifeStory(episode), query: { asset: episode.assetId } });

  return (
    <li>
      <Link href={href} className="group glass block overflow-hidden rounded-2xl transition hover:border-gold/60">
        <div className="relative aspect-video bg-black/50">
          {/* eslint-disable-next-line @next/next/no-img-element -- ảnh bìa đi qua asset redirect/YouTube CDN */}
          {thumb ? <img src={thumb} alt="" loading="lazy" decoding="async" className="size-full object-cover transition group-hover:scale-[1.02]" />
            : <Clapperboard size={28} className="absolute inset-0 m-auto text-white/20" aria-hidden />}
          {state && <span className="absolute left-1.5 top-1.5"><Chip tone={state.tone}>{state.text}</Chip></span>}
          {episode.hasDraft && <span className="absolute right-1.5 top-1.5"><Chip tone="warn">Có nháp</Chip></span>}
          {length && <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 text-sm tabular-nums text-white">{length}</span>}
                  </div>
        <div className="space-y-1 p-3">
          <p className="line-clamp-2 text-base font-medium leading-snug" title={episode.title}>{episode.title}</p>
          <p className="truncate text-sm text-muted">#{episode.id} · {episode.seriesTitle} · Chương {episode.chapterNo}</p>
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
    <PageHeader title="Xưởng dựng phim" backHref="/studio" />
    <p className="text-base text-muted">{shown.length} bản xuất{drafts > 0 && ` · ${drafts} đang có nháp`}. Bấm một thẻ để mở trình dựng.</p>
    <form action="/studio/edit" className="flex gap-2">
      <input name="q" type="search" aria-label="Tìm bản dựng" defaultValue={query} maxLength={MAX_SEARCH_LENGTH} placeholder="Tìm theo tập hoặc truyện" className={`${FIELD_CLASS} min-w-0 flex-1`} />
      <button type="submit" className={`btn-secondary flex items-center gap-2 ${BUTTON_CLASS}`}><Search size={SEARCH_ICON_SIZE} aria-hidden />Tìm</button>
    </form>
    {!exports.length && <EmptyNote title="Chưa có bản xuất phù hợp" hint={query ? "Thử từ khoá khác hoặc xoá ô tìm kiếm." : "Bản xuất xuất hiện sau khi video được dựng xong."} />}
    <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
      {shown.map((episode) => <ExportCard key={episode.id} episode={episode} />)}
    </ul>
    <nav aria-label="Trang bản dựng" className="flex justify-center gap-3 text-base">
      {page > 1 && <Link href={nextPageHref(page - 1)} className="btn-secondary inline-flex min-h-12 items-center !text-base">Trang trước</Link>}
      {exports.length > EDITOR_PAGE_SIZE && <Link href={nextPageHref(page + 1)} className="btn-secondary inline-flex min-h-12 items-center !text-base">Trang sau</Link>}
    </nav>
  </>;
}
