import { Clapperboard, Plus, SearchX } from "lucide-react";
import Link from "next/link";
import { LiveRefresh } from "@/components/live-refresh";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Bone } from "@/components/skeletons";
import { VideoLibraryRow } from "@/components/studio-cards";
import { VideoSearch } from "@/components/video-search";
import type { Video } from "@/db/schema";
import { pageList } from "@/lib/paging";
import { videoCards, videoCount, type VideoKind } from "@/lib/studio";
import { readStatsSnapshot } from "@/lib/youtube-stats";
import { viewChannel } from "@/lib/channel-filter";

const FILTERS: { id: string; label: string; statuses?: Video["status"][]; kind?: VideoKind }[] = [
  { id: "all", label: "Tất cả" },
  { id: "episode", label: "Tập", kind: "episode" },
  { id: "short", label: "Short", kind: "short" },
  { id: "internal", label: "Chương (nội bộ)", kind: "internal" },
  { id: "running", label: "Đang làm", statuses: ["queued", "rendering"] },
  { id: "ready", label: "Chờ đăng", statuses: ["ready"] },
  { id: "published", label: "Đã đăng", statuses: ["published"] },
  { id: "failed", label: "Lỗi", statuses: ["failed"] },
];

export default function VideosPage({ searchParams }: PageProps<"/videos">) {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      <PageHeader
        eyebrow="Thư viện"
        title="Video"
        description="Mọi chương, tập và Short — đang làm, chờ đăng hay đã lên kênh."
        actions={
          <Link href="/series" className="btn-secondary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            <Plus className="size-4" aria-hidden="true" /> Tạo từ truyện
          </Link>
        }
      />
      <Suspense fallback={null}>
        <YoutubeNotice searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<Bone className="h-16 w-full" />}>
        <div className="space-y-2 rounded-lg border border-border bg-surface-1 p-2.5">
          <VideoSearch />
          <Tabs searchParams={searchParams} />
        </div>
      </Suspense>
      <Suspense fallback={<VideoListSkeleton />}>
        <VideoList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function VideoListSkeleton() {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-surface-1" aria-busy="true" aria-label="Đang tải video">
      {Array.from({ length: 5 }, (_, index) => (
        <li key={index} className="flex items-center gap-3 px-3 py-3 sm:px-4">
          <Bone className="h-10 w-14 shrink-0 sm:h-12 sm:w-20" />
          <div className="flex-1 space-y-2">
            <Bone className="h-4 w-3/5" />
            <Bone className="h-3 w-1/3" />
          </div>
        </li>
      ))}
    </ul>
  );
}

const YT_NOTICE: Record<string, { tone: string; text: string }> = {
  connected: { tone: "text-jade", text: "Đã kết nối kênh YouTube." },
  error: { tone: "text-danger", text: "Kết nối YouTube lỗi — thử lại." },
  "wrong-channel": {
    tone: "text-danger",
    text: "Chọn nhầm kênh ở màn Google (vd kênh cá nhân mang tên mình thay vì kênh Chuyện Đời Lắng Đọng) — bấm kết nối lại và chọn đúng kênh trong danh sách tài khoản.",
  },
};

/** Kết quả quay về từ /api/youtube/callback (?youtube=…). */
async function YoutubeNotice({ searchParams }: { searchParams: PageProps<"/videos">["searchParams"] }) {
  const v = (await searchParams).youtube;
  const n = YT_NOTICE[Array.isArray(v) ? v[0] : (v ?? "")];
  return n ? <p role="status" className={`rounded-lg border border-border bg-surface-1 px-3 py-2 text-sm ${n.tone}`}>{n.text}</p> : null;
}

const PAGE_SIZE = 8;

async function current(searchParams: PageProps<"/videos">["searchParams"]) {
  const f = (await searchParams).loc;
  return FILTERS.find((x) => x.id === f) ?? FILTERS[0];
}

/** Đọc q (tìm kiếm) và page (trang, từ 1) từ URL. */
async function query(searchParams: PageProps<"/videos">["searchParams"]) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(sp.q).slice(0, 80);
  const page = Math.max(1, Math.floor(Number(one(sp.page)) || 1));
  return { q, page };
}

/** URL giữ bộ lọc + tìm kiếm, đổi trang. */
function href(loc: string, q: string, page = 1) {
  const p = new URLSearchParams();
  if (loc !== "all") p.set("loc", loc);
  if (q) p.set("q", q);
  if (page > 1) p.set("page", String(page));
  const s = p.toString();
  return s ? `/videos?${s}` : "/videos";
}

async function Tabs({ searchParams }: { searchParams: PageProps<"/videos">["searchParams"] }) {
  const [activeFilter, { q }] = await Promise.all([current(searchParams), query(searchParams)]);
  return (
    <nav className="flex flex-wrap gap-1" aria-label="Lọc video">
      {FILTERS.map((f) => (
        <Link
          key={f.id}
          href={href(f.id, q)}
          aria-current={f.id === activeFilter.id ? "page" : undefined}
          className="rounded border border-transparent px-2.5 py-1.5 text-xs text-muted hover:bg-surface-2 hover:text-foreground aria-current:border-border aria-current:bg-surface-3 aria-current:font-medium aria-current:text-foreground"
        >
          {f.label}
        </Link>
      ))}
    </nav>
  );
}

async function VideoList({ searchParams }: { searchParams: PageProps<"/videos">["searchParams"] }) {
  await connection();
  const [f, { q, page }] = await Promise.all([current(searchParams), query(searchParams)]);
  const filter = { statuses: f.statuses, kind: f.kind, q, channel: await viewChannel() };
  const [list, total, stats] = await Promise.all([
    videoCards({ ...filter, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    videoCount(filter),
    readStatsSnapshot(),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (!list.length) {
    const EmptyIcon = q ? SearchX : Clapperboard;
    const emptyHeading = f.id === "all" ? "Chưa có video nào" : "Mục này đang trống";
    const showAllVideos = Boolean(q) || f.id !== "all";
    return (
      <div className="rounded-lg border border-border bg-surface-1 px-5 py-10 text-center">
        <EmptyIcon aria-hidden="true" className="mx-auto mb-3 size-5 text-muted" />
        <h2 className="break-words text-base font-semibold">{q ? `Không thấy video nào cho “${q}”` : emptyHeading}</h2>
        <Link href={showAllVideos ? "/videos" : "/series"} className="mt-3 inline-block text-sm text-accent-2 hover:underline">
          {showAllVideos ? "Xem tất cả video" : "Mở danh sách truyện"}
        </Link>
      </div>
    );
  }
  return (
    <>
      <LiveRefresh initial={stats.metaAt} />
      <section aria-label="Danh sách video" className="rounded-lg border border-border bg-surface-1">
        <p className="border-b border-border px-3 py-2.5 text-xs tabular-nums text-muted sm:px-4">{total} video</p>
        <ul className="divide-y divide-border">
          {list.map((video) => <li key={video.id}><VideoLibraryRow video={video} snapshot={stats.videos} /></li>)}
        </ul>
      </section>
      {pages > 1 && (
        <nav className="flex flex-wrap items-center justify-center gap-1.5 pt-2 text-sm" aria-label="Phân trang">
          <PageLink to={href(f.id, q, page - 1)} off={page <= 1} label="Trang trước">
            ←
          </PageLink>
          {pageList(page, pages).map((p, i) =>
            p === null ? (
              <span key={`gap${i}`} className="px-1 text-muted">
                …
              </span>
            ) : (
              <PageLink key={p} to={href(f.id, q, p)} on={p === page}>
                {p}
              </PageLink>
            ),
          )}
          <PageLink to={href(f.id, q, page + 1)} off={page >= pages} label="Trang sau">
            →
          </PageLink>
          <span className="ml-2 text-xs text-muted">Trang {page}/{pages}</span>
        </nav>
      )}
    </>
  );
}

function PageLink({ to, on, off, label, children }: { to: string; on?: boolean; off?: boolean; label?: string; children: React.ReactNode }) {
  const cls = "grid h-9 min-w-9 place-items-center rounded border px-2 tabular-nums";
  if (off) return <span className={`${cls} border-border opacity-30`}>{children}</span>;
  return (
    <Link href={to} aria-label={label} aria-current={on ? "page" : undefined} className={`${cls} ${on ? "border-border bg-surface-3 font-semibold" : "border-border bg-surface-1 text-muted hover:bg-surface-2 hover:text-foreground"}`}>
      {children}
    </Link>
  );
}
