import { Clapperboard, Plus, SearchX } from "lucide-react";
import Link from "next/link";
import { LiveRefresh } from "@/components/live-refresh";
import { connection } from "next/server";
import { Suspense } from "react";
import { Bone } from "@/components/skeletons";
import { VideoTile } from "@/components/studio-cards";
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
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Thư viện</p>
          <h1 className="display mt-2 text-5xl sm:text-6xl">Video</h1>
        </div>
        <Link href="/series" className="btn-secondary flex items-center gap-2">
          <Plus size={16} /> Tạo từ truyện
        </Link>
      </header>
      <Suspense fallback={null}>
        <YoutubeNotice searchParams={searchParams} />
      </Suspense>
      {/* Thanh lọc dính: cuộn xuống vẫn đổi được bộ lọc / tìm kiếm. */}
      <div className="sticky top-[calc(var(--bar-h)+1.5rem)] z-10">
        <Suspense fallback={<div className="glass-strong h-14 rounded-2xl" />}>
          <div className="glass-strong flex flex-wrap items-center justify-between gap-3 rounded-2xl p-2">
            <Tabs searchParams={searchParams} />
            <VideoSearch />
          </div>
        </Suspense>
      </div>
      <Suspense fallback={<GridSkeleton />}>
        <Grid searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function GridSkeleton() {
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy>
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="glass overflow-hidden rounded-2xl">
          <Bone className="aspect-video w-full !rounded-none" />
          <div className="space-y-2 p-4">
            <Bone className="h-3 w-1/3" />
            <Bone className="h-4 w-4/5" />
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
  return n ? <p role="status" className={`glass rounded-xl px-4 py-3 text-sm ${n.tone}`}>{n.text}</p> : null;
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
  const on = await current(searchParams);
  return (
    <nav className="seg" aria-label="Lọc video">
      {FILTERS.map((f) => (
        <Link
          key={f.id}
          href={href(f.id, "")}
          aria-current={f.id === on.id ? "page" : undefined}
          className="seg-item"
        >
          {f.label}
        </Link>
      ))}
    </nav>
  );
}

async function Grid({ searchParams }: { searchParams: PageProps<"/videos">["searchParams"] }) {
  await connection();
  const [f, { q, page }] = await Promise.all([current(searchParams), query(searchParams)]);
  const filter = { statuses: f.statuses, kind: f.kind, q, channel: await viewChannel() };
  const [list, total, stats] = await Promise.all([
    videoCards({ ...filter, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    videoCount(filter),
    readStatsSnapshot(),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (!list.length)
    return (
      <div className="glass flex flex-col items-center gap-3 rounded-3xl !border-dashed px-6 py-16 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/[.06] text-accent-2">{q ? <SearchX size={26} /> : <Clapperboard size={26} />}</span>
        <h2 className="text-lg font-bold">{q ? `Không thấy video nào cho “${q}”` : f.id === "all" ? "Chưa có video nào" : "Mục này đang trống"}</h2>
        <p className="max-w-md text-sm text-muted">
          {q ? "Thử gõ ngắn hơn, hoặc tìm theo số chương." : f.id === "all" ? "Duyệt một chương là video tự dựng (khoảng 10–20 phút)." : "Khi có video thuộc nhóm này, chúng sẽ hiện ở đây."}
        </p>
        <Link href={q || f.id !== "all" ? "/videos" : "/series"} className="btn-primary">
          {q || f.id !== "all" ? "Xem tất cả video" : "Mở danh sách truyện"}
        </Link>
      </div>
    );
  return (
    <>
      <LiveRefresh initial={stats.metaAt} />
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((v, i) => (
          <li key={v.id}>
            <VideoTile v={v} snapshot={stats.videos} index={i} />
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <nav className="flex flex-wrap items-center justify-center gap-1.5 pt-2 text-sm" aria-label="Phân trang">
          <PageLink to={href(f.id, q, page - 1)} off={page <= 1}>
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
          <PageLink to={href(f.id, q, page + 1)} off={page >= pages}>
            →
          </PageLink>
          <span className="ml-2 text-xs text-muted">{total} video · trang {page}/{pages}</span>
        </nav>
      )}
    </>
  );
}

function PageLink({ to, on, off, children }: { to: string; on?: boolean; off?: boolean; children: React.ReactNode }) {
  const cls = "grid h-10 min-w-10 place-items-center rounded-xl border px-3 tabular-nums";
  if (off) return <span className={`${cls} border-border opacity-30`}>{children}</span>;
  return (
    <Link href={to} aria-current={on ? "page" : undefined} className={`${cls} ${on ? "border-accent/60 bg-accent/20 font-semibold glow-ring" : "glass text-muted hover:border-accent/40 hover:text-foreground"}`}>
      {children}
    </Link>
  );
}
