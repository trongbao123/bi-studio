import { AlertTriangle, Clapperboard, Plus, SearchX } from "lucide-react";
import Link from "next/link";
import { LiveRefresh } from "@/components/live-refresh";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Bone } from "@/components/skeletons";
import { VideoSearch } from "@/components/video-search";
import { VideoRow } from "./video-row";
import { groupVideoErrors } from "./video-error";
import type { Video } from "@/db/schema";
import { pageList } from "@/lib/paging";
import { videoCards, videoCount, type VideoKind } from "@/lib/studio";
import { readStatsSnapshot } from "@/lib/youtube-stats";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { ApprovalRow } from "@/components/crew/approval-row";
import { STUDIO_PAGE_SIZE, studioApprovalQueue } from "@/lib/studio-command";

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
/** Tab cần người xử lý — số lượng tô màu để thấy ngay. */
const URGENT_TONE: Record<string, string> = { review: "bg-amber-500/20 text-amber-300", failed: "bg-red-500/20 text-red-300" };
const URGENT_TABS = new Set(Object.keys(URGENT_TONE));

const KIND_TABS: { id: string; label: string; kind?: VideoKind }[] = [
  { id: "all", label: "Mọi loại" },
  { id: "episode", label: "Tập" },
  { id: "short", label: "Short" },
  { id: "internal", label: "Chương (nội bộ)" },
];

export default function VideosPage({ searchParams }: PageProps<"/videos">) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <PageHeader
        compact
        title="Video"
        description="Mọi video ở một chỗ — tab đỏ/vàng là việc cần bạn xử lý."
        actions={
          <Link href="/series" className="btn-secondary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap !px-3 !py-1.5 text-sm">
            <Plus className="size-4" aria-hidden="true" /> Tạo từ truyện
          </Link>
        }
      />
      <Suspense fallback={null}>
        <YoutubeNotice searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<Bone className="h-20 w-full" />}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
          <Tabs searchParams={searchParams} />
          <VideoSearch />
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
/** Đủ lớn để gom nguyên nhân lỗi trên toàn bộ tab Kẹt/Lỗi, không chỉ trang đang xem; vẫn là 1 truy vấn bị chặn trần. */
const ERROR_SAMPLE_SIZE = 300;

/**
 * Banner gom lỗi cùng nguyên nhân phía trên danh sách — chỉ hiện ở tab Kẹt/Lỗi, đọc toàn bộ tab (không
 * chỉ trang hiện tại) nhưng TÔN TRỌNG đúng bộ lọc loại + tìm kiếm đang áp dụng, để số trên banner khớp
 * đúng những video đang hiện trong danh sách bên dưới.
 */
async function FailedErrorBanner({ channel, kind, q }: { channel: string | null; kind?: VideoKind; q: string }) {
  const rows = await videoCards({ statuses: ["failed"], channel, kind, q, limit: ERROR_SAMPLE_SIZE });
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

/** Đọc `loc` (trạng thái), `kind` (loại), `q` (tìm kiếm) và `page` từ URL. */
async function query(searchParams: PageProps<"/videos">["searchParams"]) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const status = STATUS_TABS.find((t) => t.id === one(sp.loc)) ?? ALL_TAB;
  const kind = KIND_TABS.find((t) => t.id === one(sp.kind)) ?? KIND_TABS[0];
  const q = one(sp.q).slice(0, 80);
  const page = Math.max(1, Math.floor(Number(one(sp.page)) || 1));
  return { status, kind, q, page };
}

/** URL giữ bộ lọc + tìm kiếm, đổi trạng thái/loại/trang. */
function href({ loc, kind, q, page = 1 }: { loc: string; kind: string; q: string; page?: number }) {
  const p = new URLSearchParams();
  if (loc !== "all") p.set("loc", loc);
  if (kind !== "all") p.set("kind", kind);
  if (q) p.set("q", q);
  if (page > 1) p.set("page", String(page));
  const s = p.toString();
  return s ? `/videos?${s}` : "/videos";
}

async function Tabs({ searchParams }: { searchParams: PageProps<"/videos">["searchParams"] }) {
  await connection();
  const [{ status, kind, q }, channel] = await Promise.all([query(searchParams), viewChannel()]);
  const counts = await Promise.all(STATUS_TABS.map((t) => videoCount({ statuses: t.statuses, kind: kind.kind, channel, q: "" })));
  return (
    <nav className="flex flex-wrap gap-1" aria-label="Lọc theo trạng thái">
      {STATUS_TABS.map((t, i) => {
        const active = t.id === status.id;
        const countTone = URGENT_TABS.has(t.id) && counts[i] > 0 ? URGENT_TONE[t.id] : "text-muted";
        return (
          <Link key={t.id} href={href({ loc: t.id, kind: kind.id, q })} aria-current={active ? "page" : undefined}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors ${active ? "bg-white/10 font-semibold text-white" : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"}`}>
            {t.label}
            <span className={`rounded px-1.5 text-xs tabular-nums ${countTone}`}>{counts[i]}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Tab "Cần duyệt": duyệt/trả về ngay trên dòng (cùng hàng chờ với hộp thư cũ). */
async function ReviewList({ page }: { page: number }) {
  const channel = await viewChannel();
  const rows = await studioApprovalQueue(channel, page);
  const queue = rows.slice(0, STUDIO_PAGE_SIZE);
  if (!queue.length) return <p className="rounded-lg border border-border bg-surface-1 px-5 py-10 text-center text-sm text-muted">Không có video nào chờ duyệt.</p>;
  return (
    <>
      <ul aria-label="Video chờ duyệt" className="divide-y divide-border rounded-lg border border-border bg-surface-1">
        {queue.map((video) => <ApprovalRow key={video.id} video={video} context={{ projectTitle: video.projectTitle, channelLabel: channelName(video.channel), waiting: video.waiting }} />)}
      </ul>
      {(page > 1 || rows.length > STUDIO_PAGE_SIZE) && (
        <nav aria-label="Phân trang" className="flex items-center justify-center gap-3 text-sm">
          {page > 1 && <Link className="btn-secondary" href={`/videos?loc=review&page=${page - 1}`}>Trang trước</Link>}
          <span className="text-muted">Trang {page}</span>
          {rows.length > STUDIO_PAGE_SIZE && <Link className="btn-secondary" href={`/videos?loc=review&page=${page + 1}`}>Trang sau</Link>}
        </nav>
      )}
    </>
  );
}

async function VideoList({ searchParams }: { searchParams: PageProps<"/videos">["searchParams"] }) {
  await connection();
  const [{ status, kind, q, page }, channel] = await Promise.all([query(searchParams), viewChannel()]);
  if (status.id === "review" && !q) return <ReviewList page={page} />;
  const filter = { statuses: status.statuses, kind: kind.kind, q, channel };
  const [list, total, stats] = await Promise.all([
    videoCards({ ...filter, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    videoCount(filter),
    readStatsSnapshot(),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (!list.length) {
    const EmptyIcon = q ? SearchX : Clapperboard;
    const emptyHeading = status.id === "all" && kind.id === "all" ? "Chưa có video nào" : "Mục này đang trống";
    const showAllVideos = Boolean(q) || status.id !== "all" || kind.id !== "all";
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
      {status.id === "failed" && (
        <Suspense fallback={null}>
          <FailedErrorBanner channel={channel} kind={kind.kind} q={q} />
        </Suspense>
      )}
      <section aria-label="Danh sách video" className="rounded-lg border border-border bg-surface-1">
        <p className="border-b border-border px-3 py-2.5 text-xs tabular-nums text-muted sm:px-4">{total} video</p>
        <ul className="divide-y divide-border">
          {list.map((video) => <VideoRow key={video.id} video={video} snapshot={stats.videos} />)}
        </ul>
      </section>
      {pages > 1 && (
        <nav className="flex flex-wrap items-center justify-center gap-1.5 pt-2 text-sm" aria-label="Phân trang">
          <PageLink to={href({ loc: status.id, kind: kind.id, q, page: page - 1 })} off={page <= 1} label="Trang trước">
            ←
          </PageLink>
          {pageList(page, pages).map((p, i) =>
            p === null ? (
              <span key={`gap${i}`} className="px-1 text-muted">
                …
              </span>
            ) : (
              <PageLink key={p} to={href({ loc: status.id, kind: kind.id, q, page: p })} on={p === page}>
                {p}
              </PageLink>
            ),
          )}
          <PageLink to={href({ loc: status.id, kind: kind.id, q, page: page + 1 })} off={page >= pages} label="Trang sau">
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
