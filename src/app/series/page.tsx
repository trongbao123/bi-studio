import { PageHeader } from "@/components/page-header";
import { Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { SeriesCover } from "@/components/studio-cards";
import { cachedSeriesCards } from "@/lib/cached";
import { viewChannel } from "@/lib/channel-filter";

export default function SeriesListPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Thư viện truyện"
        title="Truyện"
        description="Mỗi bộ truyện có chương, giọng đọc và kênh riêng. Mở một bộ để viết chương tiếp theo."
        actions={
          <Link href="/series/new" className="btn-primary flex items-center gap-2 !px-5 !py-3">
            <Plus size={18} strokeWidth={2.4} /> Truyện mới
          </Link>
        }
      />
      <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  const list = await cachedSeriesCards(await viewChannel());
  if (!list.length)
    return (
      <div className="glass flex flex-col items-center gap-3 rounded-3xl !border-dashed px-6 py-16 text-center">
        <h2 className="text-lg font-bold">Chưa có bộ truyện nào</h2>
        <p className="max-w-md text-sm text-muted">Viết một ý tưởng, AI dựng story bible cho bạn.</p>
        <Link href="/series/new" className="btn-primary">
          Tạo truyện đầu tiên
        </Link>
      </div>
    );
  return (
    <ul className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
      {list.map((s, i) => (
        <li key={s.id}>
          <SeriesCover s={s} index={i} />
        </li>
      ))}
    </ul>
  );
}
