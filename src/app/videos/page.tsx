import { AlertTriangle, Clapperboard, Columns3, List, Plus, SearchX } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LiveRefresh } from "@/components/live-refresh";
import { PageHeader } from "@/components/ui/page-header";
import { Bone } from "@/components/skeletons";
import { VideoSearch } from "@/components/video-search";
import type { Video } from "@/db/schema";
import { viewChannel } from "@/lib/channel-filter";
import { reviewScores } from "@/lib/home-queries";
import { pageList } from "@/lib/paging";
import { type VideoKind, videoCards, videoCount, videoSeriesFacets } from "@/lib/studio";
import { readVideoInsightsSnapshot } from "@/lib/video-insights-snapshot";
import { readStatsSnapshot } from "@/lib/youtube-stats";
import { metadataPendingIds } from "@/lib/story/metadata-hold-store";
import { SelectAll, VideoHub } from "./hub-client";
import { PanelSheet } from "./panel-sheet";
import { groupVideoErrors } from "./video-error";
import { VideoPanel } from "./video-panel";
import { VideoBoardCard, VideoRow } from "./video-row";
import { readFootballReviews } from "@/../pipeline/football-review";

/** Cỡ icon cảnh báo trong banner gom lỗi. */
const BANNER_ICON_SIZE = 16;

/**
 * MỘT danh sách video — lọc theo trạng thái (kiểu issue list), không theo loại nội dung.
 * Giữ nguyên các `id` đã dùng ở nơi khác (⌘K, trang chủ): running/ready/failed/published.
 */
const STATUS_TABS: { id: string; label: string; statuses?: Video["status"][] }[] = [
  { id: "review", label: "Cần duyệt", statuses: ["awaiting_approval", "held"] },
  { id: "failed", label: "Lỗi", statuses: ["failed"] },
  { id: "running", label: "Đang làm", statuses: ["queued", "rendering"] },
  { id: "ready", label: "Chờ đăng", statuses: ["ready"] },
  { id: "published", label: "Đã đăng", statuses: ["published"] },
  { id: "all", label: "Tất cả" },
];

const ALL_TAB = STATUS_TABS[STATUS_TABS.length - 1];
/** Cột Kanban = các tab trạng thái trừ "Tất cả", theo thứ tự luồng việc. */
const BOARD_COLUMNS = ["running", "review", "failed", "ready", "published"].map((id) => STATUS_TABS.find((t) => t.id === id)!);
/** Tab cần người xử lý — số lượng tô màu để thấy ngay. */
const URGENT_TONE: Record<string, string> = { review: "bg-amber-500/20 text-amber-300", failed: "bg-red-500/20 text-red-300" };

const KIND_TABS: { id: string; label: string; kind?: VideoKind }[] = [
  { id: "all", label: "Mọi loại" },
  { id: "episode", label: "Tập" },
  { id: "short", label: "Short" },
  { id: "internal", label: "Chương nội bộ" },
];

const PAGE_SIZE = 20;
const BOARD_COLUMN_SIZE = 12;
/** Đủ lớn để gom nguyên nhân lỗi trên toàn bộ tab Lỗi, không chỉ trang đang xem; vẫn là 1 truy vấn bị chặn trần. */
const ERROR_SAMPLE_SIZE = 300;

type SearchParams = PageProps<"/videos">["searchParams"];
type Query = Awaited<ReturnType<typeof query>>;

export default function VideosPage({ searchParams }: PageProps<"/videos">) {
  return (
    <div className="space-y-3">
      <PageHeader
        title="Video"
        action={
          <Link href="/stories" className="btn-secondary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap !px-3 !py-1.5 text-sm">
            <Plus className="size-4" aria-hidden="true" /> Tạo từ truyện
          </Link>
        }
      />
      <p className="text-sm text-muted max-lg:hidden">Chọn một dòng để xem ở panel phải · J/K chuyển · A duyệt · R trả về · X chọn nhiều.</p>
      <Suspense fallback={null}>
        <YoutubeNotice searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<HubSkeleton />}>
        <Hub searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function HubSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Đang tải video">
      <Bone className="h-9 w-full" />
      <ul className="divide-y divide-border rounded-lg border border-border bg-surface-1">
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index} className="flex items-center gap-3 px-3 py-3 sm:px-4">
            <Bone className="h-12 w-20 shrink-0" />
            <div className="flex-1 space-y-2"><Bone className="h-4 w-3/5" /><Bone className="h-3 w-1/3" /></div>
          </li>
        ))}
      </ul>
    </div>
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
async function YoutubeNotice({ searchParams }: { searchParams: SearchParams }) {
  const v = (await searchParams).youtube;
  const n = YT_NOTICE[Array.isArray(v) ? v[0] : (v ?? "")];
  return n ? <p role="status" className={`rounded-lg border border-border bg-surface-1 px-3 py-2 text-sm ${n.tone}`}>{n.text}</p> : null;
}

/** Đọc bộ lọc từ URL: `loc` (trạng thái), `kind`, `series`, `q`, `page`, `view` (list/board), `v` (video mở ở panel). */
async function query(searchParams: SearchParams) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const positive = (v: string) => { const n = Math.floor(Number(v)); return Number.isSafeInteger(n) && n > 0 ? n : null; };
  return {
    status: STATUS_TABS.find((t) => t.id === one(sp.loc)) ?? ALL_TAB,
    kind: KIND_TABS.find((t) => t.id === one(sp.kind)) ?? KIND_TABS[0],
    seriesId: positive(one(sp.series)),
    q: one(sp.q).slice(0, 80),
    page: positive(one(sp.page)) ?? 1,
    board: one(sp.view) === "board",
    open: positive(one(sp.v)),
  };
}

/** URL giữ mọi bộ lọc, chỉ đổi phần truyền vào. `v` mặc định bị bỏ (đổi bộ lọc = đóng panel). */
function href(base: Query, change: Partial<{ loc: string; kind: string; series: number | null; page: number; board: boolean; v: number | null }> = {}) {
  const loc = change.loc ?? base.status.id;
  const kind = change.kind ?? base.kind.id;
  const series = change.series === undefined ? base.seriesId : change.series;
  const board = change.board ?? base.board;
  const p = new URLSearchParams();
  if (loc !== "all") p.set("loc", loc);
  if (kind !== "all") p.set("kind", kind);
  if (series) p.set("series", String(series));
  if (base.q) p.set("q", base.q);
  if (board) p.set("view", "board");
  if ((change.page ?? 1) > 1) p.set("page", String(change.page));
  if (change.v) p.set("v", String(change.v));
  const s = p.toString();
  return s ? `/videos?${s}` : "/videos";
}

async function Hub({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const [q, channel] = await Promise.all([query(searchParams), viewChannel()]);
  const base = { kind: q.kind.kind, q: q.q, channel };
  const [counts, facets] = await Promise.all([
    Promise.all(STATUS_TABS.map((t) => videoCount({ ...base, seriesId: q.seriesId, statuses: t.statuses }))),
    videoSeriesFacets({ ...base, statuses: q.status.statuses }),
  ]);
  const countOf = (id: string) => counts[STATUS_TABS.findIndex((t) => t.id === id)];

  return (
    <>
      <div className="space-y-2 lg:flex lg:flex-wrap lg:items-center lg:justify-between lg:gap-2 lg:space-y-0 lg:border-b lg:border-border lg:pb-2">
        <nav className="flex gap-2 overflow-x-auto max-lg:-mx-4 max-lg:px-4 max-lg:pb-1 [scrollbar-width:none] lg:flex-wrap lg:gap-1" aria-label="Lọc theo trạng thái">
          {(q.board ? [ALL_TAB] : STATUS_TABS).map((t) => {
            const active = t.id === q.status.id;
            const n = countOf(t.id);
            const tone = URGENT_TONE[t.id] && n > 0 ? URGENT_TONE[t.id] : "text-muted";
            return (
              <Link key={t.id} href={href(q, { loc: t.id })} aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-1.5 text-base transition-colors max-lg:min-h-11 lg:rounded-md lg:border-transparent lg:px-3 lg:text-sm ${active ? "border-white/25 bg-white/10 font-semibold text-white" : "border-border text-zinc-300 hover:bg-white/5 hover:text-zinc-100 lg:text-zinc-400"}`}>
                {t.label}
                <span className={`rounded px-1.5 text-sm tabular-nums lg:text-xs ${tone}`}>{n}</span>
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          <VideoSearch />
          <div className="flex rounded-md border border-border p-0.5 max-lg:hidden" role="group" aria-label="Kiểu xem">
            <Link href={href(q, { board: false })} aria-current={!q.board ? "true" : undefined} title="Danh sách"
              className={`icon-btn !size-7 ${!q.board ? "bg-white/10 text-white" : "text-muted"}`}><List className="size-4" aria-hidden="true" /><span className="sr-only">Danh sách</span></Link>
            <Link href={href(q, { board: true, loc: "all" })} aria-current={q.board ? "true" : undefined} title="Kanban"
              className={`icon-btn !size-7 ${q.board ? "bg-white/10 text-white" : "text-muted"}`}><Columns3 className="size-4" aria-hidden="true" /><span className="sr-only">Kanban</span></Link>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto text-sm max-lg:-mx-4 max-lg:px-4 [scrollbar-width:none] lg:flex-wrap lg:text-xs" aria-label="Lọc theo loại và truyện">
        {KIND_TABS.map((t) => (
          <Chip key={t.id} to={href(q, { kind: t.id })} on={t.id === q.kind.id}>{t.label}</Chip>
        ))}
        {facets.length > 1 && <span className="mx-1 h-4 w-px shrink-0 bg-border" aria-hidden="true" />}
        {facets.length > 1 && <Chip to={href(q, { series: null })} on={!q.seriesId}>Mọi truyện</Chip>}
        {facets.length > 1 && facets.map((f) => (
          <Chip key={f.id} to={href(q, { series: f.id })} on={f.id === q.seriesId} title={f.title}>
            <span className="max-w-40 truncate">{f.title}</span><span className="tabular-nums text-muted">{f.n}</span>
          </Chip>
        ))}
      </div>

      {q.board ? <Board q={q} channel={channel} /> : <ListView q={q} channel={channel} total={countOf(q.status.id)} />}
    </>
  );
}

function Chip({ to, on, title, children }: { to: string; on: boolean; title?: string; children: React.ReactNode }) {
  return (
    <Link href={to} title={title} aria-current={on ? "true" : undefined}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 transition-colors max-lg:min-h-11 ${on ? "border-accent-2/50 bg-accent-2/10 text-foreground" : "border-border text-muted hover:text-foreground"}`}>
      {children}
    </Link>
  );
}

/** Banner gom lỗi cùng nguyên nhân — chỉ ở tab Lỗi, đọc toàn tab nhưng theo đúng bộ lọc đang áp. */
async function FailedErrorBanner({ q, channel }: { q: Query; channel: string | null }) {
  const rows = await videoCards({ statuses: ["failed"], channel, kind: q.kind.kind, q: q.q, seriesId: q.seriesId, limit: ERROR_SAMPLE_SIZE });
  const groups = groupVideoErrors(rows.flatMap((row) => (row.error ? [row.error] : [])));
  if (!groups.length) return null;
  return (
    <ul aria-label="Nguyên nhân lỗi thường gặp" className="space-y-2">
      {groups.map((group) => (
        <li key={group.id} className="flex items-start gap-2.5 rounded-[10px] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
          <AlertTriangle size={BANNER_ICON_SIZE} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span><b className="font-semibold">{group.count} video</b> lỗi vì <b className="font-semibold">{group.label}</b> — {group.fix}.</span>
        </li>
      ))}
    </ul>
  );
}

async function ListView({ q, channel, total }: { q: Query; channel: string | null; total: number }) {
  const [list, stats, insights] = await Promise.all([
    videoCards({ statuses: q.status.statuses, kind: q.kind.kind, q: q.q, seriesId: q.seriesId, channel, limit: PAGE_SIZE, offset: (q.page - 1) * PAGE_SIZE }),
    readStatsSnapshot(),
    readVideoInsightsSnapshot(),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (!list.length) return <Empty q={q} />;
  // Mở sẵn video đầu khi chưa chọn — vào tab Cần duyệt là duyệt được ngay bằng phím.
  const active = q.open ?? list[0].id;
  const order = list.map((v) => v.id);
  const scores = await reviewScores(order);
  const metadataPending = await metadataPendingIds(order);
  const now = new Date();
  const filterQuery = href(q, { page: q.page }).split("?")[1] ?? "";
  const reviews = await readFootballReviews(order);
  const rerenderBlocked = [...reviews.keys()];
  const republishBlocked = rerenderBlocked.filter((id) => reviews.get(id)?.expired);

  return (
    <VideoHub order={order} active={active} filterQuery={filterQuery} metadataPending={metadataPending} rerenderBlocked={rerenderBlocked} republishBlocked={republishBlocked}>
      <LiveRefresh initial={stats.metaAt} />
      {q.status.id === "failed" && <Suspense fallback={null}><FailedErrorBanner q={q} channel={channel} /></Suspense>}
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)] 2xl:grid-cols-[minmax(0,1fr)_480px]">
        <section aria-label="Danh sách video" className="min-w-0 rounded-2xl border border-border bg-surface-1 max-lg:overflow-hidden lg:rounded-lg">
          <div className="flex items-center gap-3 border-b border-border px-3 py-2 text-xs text-muted sm:px-4">
            <span className="max-lg:hidden"><SelectAll ids={order} /></span>
            <span className="text-sm tabular-nums lg:text-xs">{total} video</span>
            <span className="ml-auto hidden gap-6 pr-1 md:flex"><span>Tiến độ</span><span className="w-16 text-right text-[13.5px] max-lg:hidden">CTR</span><span className="w-16 text-right text-[13.5px] max-lg:hidden">Giữ chân</span><span className="w-12 text-right">Dài</span></span>
          </div>
          <ul className="divide-y divide-border">
            {list.map((video) => (
              <VideoRow key={video.id} video={video} snapshot={stats.videos} insights={insights} active={video.id === active} opened={video.id === q.open} scores={scores.get(video.id)} now={now} openHref={href(q, { page: q.page, v: video.id })} review={reviews.get(video.id)} />
            ))}
          </ul>
          {pages > 1 && <Pager q={q} pages={pages} />}
        </section>
        <PanelSheet open={q.open !== null} closeHref={href(q, { page: q.page })}>
          <Suspense key={active} fallback={<Bone className="h-[520px] w-full" />}>
            <VideoPanel id={active} />
          </Suspense>
        </PanelSheet>
      </div>
    </VideoHub>
  );
}

function Pager({ q, pages }: { q: Query; pages: number }) {
  return (
    <nav className="flex flex-wrap items-center justify-center gap-1.5 border-t border-border px-3 py-2.5 text-sm" aria-label="Phân trang">
      <PageLink to={href(q, { page: q.page - 1 })} off={q.page <= 1} label="Trang trước">←</PageLink>
      {pageList(q.page, pages).map((p, i) =>
        p === null ? <span key={`gap${i}`} className="px-1 text-muted">…</span> : <PageLink key={p} to={href(q, { page: p })} on={p === q.page}>{p}</PageLink>,
      )}
      <PageLink to={href(q, { page: q.page + 1 })} off={q.page >= pages} label="Trang sau">→</PageLink>
    </nav>
  );
}

async function Board({ q, channel }: { q: Query; channel: string | null }) {
  const filter = { kind: q.kind.kind, q: q.q, seriesId: q.seriesId, channel };
  const columns = await Promise.all(BOARD_COLUMNS.map(async (col) => ({
    col,
    total: await videoCount({ ...filter, statuses: col.statuses }),
    list: await videoCards({ ...filter, statuses: col.statuses, limit: BOARD_COLUMN_SIZE }),
  })));
  const order = columns.flatMap((c) => c.list.map((v) => v.id));
  const metadataPending = await metadataPendingIds(order);
  const reviews = await readFootballReviews(order);
  const rerenderBlocked = [...reviews.keys()];
  const republishBlocked = rerenderBlocked.filter((id) => reviews.get(id)?.expired);

  return (
    <VideoHub order={order} active={null} filterQuery="" metadataPending={metadataPending} rerenderBlocked={rerenderBlocked} republishBlocked={republishBlocked}>
      <div className="grid snap-x auto-cols-[minmax(240px,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2">
        {columns.map(({ col, total, list }) => (
          <section key={col.id} aria-label={col.label} className="flex min-h-40 snap-start flex-col rounded-lg border border-border bg-surface-1/60">
            <header className="flex items-center justify-between border-b border-border px-3 py-2 text-sm">
              <span className="font-semibold">{col.label}</span>
              <span className={`rounded px-1.5 text-xs tabular-nums ${URGENT_TONE[col.id] && total ? URGENT_TONE[col.id] : "text-muted"}`}>{total}</span>
            </header>
            <ul className="flex-1 space-y-2 p-2">
              {list.map((video) => <VideoBoardCard key={video.id} video={video} openHref={href({ ...q, board: false }, { loc: col.id, v: video.id, board: false })} />)}
              {!list.length && <li className="px-1 py-6 text-center text-xs text-muted">Trống</li>}
            </ul>
            {total > list.length && (
              <Link href={href(q, { loc: col.id, board: false })} className="border-t border-border px-3 py-2 text-center text-xs text-accent-2 hover:underline">
                Xem cả {total} video
              </Link>
            )}
          </section>
        ))}
      </div>
    </VideoHub>
  );
}

function emptyHeading(search: string, filtered: boolean) {
  if (search) return `Không thấy video nào cho “${search}”`;
  return filtered ? "Mục này đang trống" : "Chưa có video nào";
}

function Empty({ q }: { q: Query }) {
  const EmptyIcon = q.q ? SearchX : Clapperboard;
  const filtered = Boolean(q.q) || q.status.id !== "all" || q.kind.id !== "all" || Boolean(q.seriesId);
  return (
    <div className="rounded-lg border border-border bg-surface-1 px-5 py-10 text-center">
      <EmptyIcon aria-hidden="true" className="mx-auto mb-3 size-5 text-muted" />
      <h2 className="break-words text-base font-semibold">{emptyHeading(q.q, filtered)}</h2>
      <Link href={filtered ? "/videos" : "/series"} className="mt-3 inline-block text-sm text-accent-2 hover:underline">
        {filtered ? "Xem tất cả video" : "Mở danh sách truyện"}
      </Link>
    </div>
  );
}

function PageLink({ to, on, off, label, children }: { to: string; on?: boolean; off?: boolean; label?: string; children: React.ReactNode }) {
  const cls = "grid h-8 min-w-8 place-items-center max-lg:h-11 max-lg:min-w-11 rounded border px-2 tabular-nums";
  if (off) return <span className={`${cls} border-border opacity-30`}>{children}</span>;
  return (
    <Link href={to} aria-label={label} aria-current={on ? "page" : undefined} className={`${cls} ${on ? "border-border bg-surface-3 font-semibold" : "border-border bg-surface-1 text-muted hover:bg-surface-2 hover:text-foreground"}`}>
      {children}
    </Link>
  );
}

