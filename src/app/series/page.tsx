import { BookOpen, Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { SeriesLibraryRow } from "@/components/studio-cards";
import { cachedSeriesCards } from "@/lib/cached";
import { viewChannel } from "@/lib/channel-filter";

export default function SeriesListPage() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <header className="flex items-center justify-between gap-3 border-b border-border pb-3">
        <h1 className="text-xl font-semibold tracking-tight">Truyện</h1>
        <Link href="/series/new" className="btn-primary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap !px-3 !py-2 text-sm">
          <Plus className="size-4" aria-hidden="true" /> Truyện mới
        </Link>
      </header>
      <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải truyện…</p>}>
        <SeriesList />
      </Suspense>
    </div>
  );
}

async function SeriesList() {
  const series = await cachedSeriesCards(await viewChannel());
  if (!series.length) {
    return (
      <div className="rounded-lg border border-border bg-surface-1 px-5 py-10 text-center">
        <BookOpen className="mx-auto mb-3 size-5 text-muted" aria-hidden="true" />
        <h2 className="text-base font-semibold">Chưa có bộ truyện nào</h2>
        <Link href="/series/new" className="mt-3 inline-block text-sm text-accent-2 hover:underline">
          Tạo truyện đầu tiên
        </Link>
      </div>
    );
  }
  return (
    <section aria-label="Danh sách truyện" className="rounded-lg border border-border bg-surface-1">
      <p className="border-b border-border px-3 py-2.5 text-xs tabular-nums text-muted sm:px-4">{series.length} bộ truyện</p>
      <ul className="divide-y divide-border">
        {series.map((story) => <li key={story.id}><SeriesLibraryRow story={story} /></li>)}
      </ul>
    </section>
  );
}
