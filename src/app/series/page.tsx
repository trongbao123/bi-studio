import { SeriesPauseControl } from "@/components/series-pause-control";
import { BookOpen, Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { SeriesCardLink } from "@/components/series-card";
import { Bone } from "@/components/skeletons";
import { cachedSeriesCards } from "@/lib/cached";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { groupSeriesByChannel } from "@/lib/series-groups";

const ICON_SIZE = 20;
const EMPTY_ICON_SIZE = 24;
/** Kênh có tối đa chừng này bộ thì chia sẻ một hàng với kênh kế bên, kênh nhiều bộ chiếm cả hàng. */
const SHARED_ROW_MAX_ITEMS = 2;

export default function SeriesListPage() {
  return (
    <div className="page-wrap space-y-6">
      <header className="flex items-end justify-between gap-3">
        <h1 className="display text-4xl sm:text-5xl">Truyện</h1>
        <Link href="/series/new" className="btn-primary inline-flex min-h-12 shrink-0 items-center gap-1.5 whitespace-nowrap !text-base">
          <Plus size={ICON_SIZE} aria-hidden="true" /> Truyện mới
        </Link>
      </header>
      <Suspense fallback={<Bone className="h-64 w-full rounded-2xl" />}>
        <SeriesList />
      </Suspense>
    </div>
  );
}

async function SeriesList() {
  const series = await cachedSeriesCards(await viewChannel());
  if (!series.length) {
    return (
      <div className="glass rounded-2xl px-5 py-10 text-center">
        <BookOpen size={EMPTY_ICON_SIZE} className="mx-auto mb-3 text-muted" aria-hidden="true" />
        <h2 className="text-lg font-semibold">Chưa có bộ truyện nào</h2>
        <Link href="/series/new" className="btn-primary mt-4 inline-flex min-h-12 items-center !text-base">
          Tạo truyện đầu tiên
        </Link>
      </div>
    );
  }

  return (
    <div className="grid items-start gap-x-6 gap-y-6 xl:grid-cols-2">
      {groupSeriesByChannel(series).map((group) => (
        <section key={group.channel} aria-label={channelName(group.channel)} className={`space-y-3 ${group.items.length > SHARED_ROW_MAX_ITEMS ? "col-span-full" : ""}`}>
          <h2 className="flex items-baseline gap-2 text-xl font-bold">
            {channelName(group.channel)}
            <span className="text-base font-normal text-muted">{group.items.length} bộ</span>
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-3">
            {group.items.map((story) => <li key={story.id}><SeriesCardLink story={story} /><SeriesPauseControl seriesId={story.id} autopilot={story.autopilot} /></li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
