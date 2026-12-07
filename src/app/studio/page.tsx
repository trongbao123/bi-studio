import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Activity, AlertCircle, ArrowUpRight, CircleCheck, Clapperboard, Clock3, Cpu } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { roleById } from "@/lib/crew/roster";
import { LIMIT_SOURCE_TEXT, quotaBalance } from "@/lib/limits";
import { loadLimits } from "@/lib/limits-data";
import { studioBottleneck, studioProduction } from "@/lib/studio-command";
import { BADGE_BASE, TONE_RUN, TONE_WAIT, TONE_ERROR, TONE_NEUTRAL } from "@/lib/studio/ops-status-tone";
import { needsReconnect } from "@/lib/youtube";

export const metadata: Metadata = { title: "Điều phối sản xuất" };

const ICON_SIZE = 16;
const SMALL_ICON_SIZE = 13;

type StudioSnapshot = Awaited<ReturnType<typeof studioProduction>>;
type FilmPreview = StudioSnapshot["production"];
type StudioFilm = FilmPreview["films"][number];

/** Hộp số liệu dùng chung cho tấm thẻ và dòng danh sách; đổi màu theo `tone`, chữ đủ lớn để chủ kênh đọc nhanh trên điện thoại. */
const TONE_TEXT: Record<string, string> = { neutral: "text-foreground", active: "text-accent-2", waiting: "text-gold", danger: "text-danger" };
const PANEL = "overflow-hidden rounded-xl border border-white/10 bg-black/25";
const PANEL_HEAD = "flex min-h-10 items-center justify-between gap-3 border-b border-white/10 px-4";
const ROW_LINK = "flex items-center gap-1 text-xs text-gold hover:underline";
const EMPTY = "px-4 py-5 text-center text-sm text-muted";

export default function StudioCommandCenterPage() {
  return (
    <div className="space-y-4 pb-8">
      <PageHeader title="Điều phối sản xuất" description="Việc đang chạy, đang kẹt và cần duyệt." />
      <Suspense fallback={null}>
        <Reconnect />
      </Suspense>
      <Suspense fallback={<p role="status" className={EMPTY}>Đang tải tiến độ sản xuất…</p>}>
        <Workspace>
          <Suspense fallback={<p role="status" className={EMPTY}>Đang tải nút thắt…</p>}>
            <Bottleneck />
          </Suspense>
          <Suspense fallback={<p role="status" className={EMPTY}>Đang đọc hạn mức…</p>}>
            <Resources />
          </Suspense>
        </Workspace>
      </Suspense>
    </div>
  );
}

async function Reconnect() {
  await connection();
  const channels = ["lich-su", "chuyen-doi"];
  const states = await Promise.all(channels.map((channel) => needsReconnect(channel)));
  const disconnected = channels.filter((_, index) => states[index]);
  if (!disconnected.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-gold">
      <AlertCircle size={ICON_SIZE} aria-hidden="true" className="shrink-0" />
      {disconnected.map((channel) => (
        <a key={channel} href={`/api/youtube/connect?channel=${channel}`} className="font-medium hover:underline">
          Kết nối lại YouTube · {channelName(channel)}
        </a>
      ))}
    </div>
  );
}

function isActive(film: StudioFilm) {
  return film.status === "rendering" || film.uploadStatus === "uploading";
}

async function Workspace({ children }: { children: ReactNode }) {
  const { totals, production, attention } = await studioProduction(await viewChannel());
  return (
    <>
      <DashboardMetrics totals={totals} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-4">
          <ProductionTable {...production} />
          <CrewActivity films={[...production.films, ...attention.films]} />
        </div>
        <aside aria-label="Hàng xử lý và hạn mức" className="min-w-0 space-y-4">
          <ActionQueue {...attention} />
          {children}
        </aside>
      </div>
    </>
  );
}

function DashboardMetrics({ totals }: { totals: StudioSnapshot["totals"] }) {
  const metrics = [
    { label: "Phim trong sản xuất", count: totals.films, icon: Clapperboard, href: "#production", tone: "neutral", detail: `${totals.projects} dự án` },
    { label: "Đang dựng", count: totals.rendering, icon: Activity, href: "/studio/monitor", tone: "active" },
    { label: "Chờ duyệt", count: totals.approving, icon: CircleCheck, href: "/studio/inbox?view=approvals", tone: "waiting" },
    { label: "Cần xử lý", count: totals.attention, icon: AlertCircle, href: "/studio/tasks", tone: "danger" },
  ];
  return (
    <section aria-label="Tổng quan sản xuất" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {metrics.map(({ label, count, icon: Icon, href, tone, detail }, index) => {
        const active = count > 0 ? tone : "neutral";
        return (
          <Link key={label} href={href} className="lift reveal rounded-xl border border-white/10 bg-black/25 p-3 hover:border-white/20" style={{ "--i": index } as React.CSSProperties}>
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <Icon size={SMALL_ICON_SIZE} aria-hidden="true" className={TONE_TEXT[active]} /> {label}
            </span>
            <span className="mt-1 flex items-baseline gap-2">
              <b className={`tabular text-2xl font-bold tracking-tight ${TONE_TEXT[active]}`}>{count}</b>
              {detail && <small className="text-xs text-muted">{detail}</small>}
            </span>
          </Link>
        );
      })}
    </section>
  );
}

function PanelHeading({ id, title, href, link }: { id: string; title: string; href?: string; link?: string }) {
  return (
    <header className={PANEL_HEAD}>
      <h2 id={id} className="text-sm font-semibold">{title}</h2>
      {href && link && <Link href={href} className={ROW_LINK}>{link} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>}
    </header>
  );
}

function ProductionTable({ films, truncated }: FilmPreview) {
  return (
    <section id="production" aria-labelledby="production-title" className={PANEL}>
      <PanelHeading id="production-title" title="Dây chuyền sản xuất" href="/videos" link="Tất cả video" />
      {films.length ? (
        <ul className="divide-y divide-border">
          {films.map((film) => <FilmRow key={film.id} film={film} />)}
        </ul>
      ) : <p className={EMPTY}>Chưa có phim đang dựng hoặc xếp lịch dựng.</p>}
      {truncated && (
        <Link href="/videos" className={`${ROW_LINK} border-t border-white/10 px-4 py-2.5`}>
          Còn phim khác · Xem tất cả video <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

function FilmRow({ film }: { film: StudioFilm }) {
  const { progress, label } = film.stage;
  const active = isActive(film);
  const project = film.projectTitle !== channelName(film.channel) ? `${film.projectTitle} · ${channelName(film.channel)}` : film.projectTitle;
  return (
    <li data-active={active} className="flex items-center gap-3 px-4 py-2.5 data-[active=true]:bg-accent-2/5">
      <div className="min-w-0 flex-1">
        <Link href={`/videos/${film.id}`} title={film.title} className="block truncate text-sm font-medium hover:underline">{film.title}</Link>
        <p className="truncate text-xs text-muted" title={project}>{project}</p>
      </div>
      {progress && (
        <div className="hidden shrink-0 items-center gap-2 text-xs tabular-nums text-accent-2 sm:flex">
          <progress max={progress.total} value={progress.done} aria-label={label} className="h-1.5 w-14 overflow-hidden rounded-full [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-accent-2" />
          <span>{progress.done}/{progress.total}</span>
        </div>
      )}
      <span className={`${BADGE_BASE} shrink-0 ${active ? TONE_RUN : TONE_NEUTRAL}`}>{label}</span>
    </li>
  );
}

function ActionQueue({ films, truncated }: FilmPreview) {
  return (
    <section aria-labelledby="queue-title" className={PANEL}>
      <PanelHeading id="queue-title" title="Hàng cần xử lý" href="/studio/inbox" link="Mở hộp thư" />
      {films.length ? (
        <ul className="divide-y divide-border">{films.map((film) => <QueueRow key={film.id} film={film} />)}</ul>
      ) : <p className={EMPTY}>Chưa có bản dựng cần quyết định.</p>}
      {truncated && (
        <Link href="/studio/inbox" className={`${ROW_LINK} border-t border-white/10 px-4 py-2.5`}>
          Còn mục cần xử lý · Mở hộp thư <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

function QueueRow({ film }: { film: StudioFilm }) {
  const needsReview = film.waiting || film.status === "held";
  const href = needsReview ? "/studio/inbox?view=approvals" : `/videos/${film.id}`;
  const problem = film.uploadError ?? film.error;
  return (
    <li className="px-4 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`${BADGE_BASE} ${needsReview ? TONE_WAIT : TONE_ERROR}`}>{film.stage.label}</span>
        <Link href={href} aria-label={`${needsReview ? "Mở hàng duyệt cho" : "Xem lỗi của"} ${film.title}`} className="text-xs text-gold hover:underline">{needsReview ? "Duyệt" : "Xem lỗi"}</Link>
      </div>
      <Link href={`/videos/${film.id}`} title={film.title} className="mt-1.5 block truncate text-sm font-medium hover:underline">{film.title}</Link>
      <p className="truncate text-xs text-muted">{film.projectTitle}</p>
      {problem && <p className="mt-0.5 line-clamp-1 text-xs text-red-300/90" title={problem}>{problem}</p>}
    </li>
  );
}

function CrewActivity({ films }: { films: StudioFilm[] }) {
  // Separate preview queries can observe the same film across a status transition.
  const distinctFilms = new Map(films.map((film) => [film.id, film]));
  const jobs = [...distinctFilms.values()].flatMap((film) => film.jobs.map((job) => ({ ...job, filmId: film.id, filmTitle: film.title })))
    .sort((first, second) => second.id - first.id);
  return (
    <section aria-labelledby="activity-title" className={PANEL}>
      <PanelHeading id="activity-title" title="Hoạt động đang chạy" />
      {jobs.length ? (
        <ul className="divide-y divide-border">
          {jobs.map((job) => (
            <li key={job.id} className="px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <Link href={`/studio/crew/${job.role}`} className="shrink-0 text-sm font-medium hover:underline">{roleById(job.role).title}</Link>
                {job.model && <span className="min-w-0 truncate text-xs text-muted">{job.model}</span>}
                <Link href={`/videos/${job.filmId}`} title={job.filmTitle} className={`${ROW_LINK} ml-auto min-w-0 max-w-[45%] shrink`}><span className="truncate">{job.filmTitle}</span></Link>
              </div>
              {job.summary && <p className="line-clamp-1 text-xs text-muted" title={job.summary}>{job.summary}</p>}
            </li>
          ))}
        </ul>
      ) : <p className={EMPTY}>Chưa ghi nhận công việc đang chạy ở các phim này.</p>}
    </section>
  );
}

async function Bottleneck() {
  await connection();
  const measured = await studioBottleneck(await viewChannel());
  if (!measured) return null;
  return (
    <section aria-labelledby="bottleneck" className={PANEL}>
      <h2 id="bottleneck" className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5 text-sm font-semibold">
        <Clock3 size={ICON_SIZE} aria-hidden="true" className="text-muted" /> Nút thắt 7 ngày
      </h2>
      <div className="px-4 py-2.5">
        <Link href={`/studio/crew/${measured.role}`} className="flex items-center gap-1 text-sm font-medium hover:underline">
          {roleById(measured.role).title} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
        </Link>
        <p className="text-xs text-muted">{measured.measuredJobs} lượt đã đo · {measured.meanMinutes.toFixed(1)} phút/lượt</p>
      </div>
    </section>
  );
}

const DASHBOARD_LIMITS = [
  { id: "kaggle", label: "Kaggle GPU" },
  { id: "claude-plan", label: "Claude" },
  { id: "chatgpt-plan", label: "Codex" },
] as const;

async function Resources() {
  await connection();
  const limits = await loadLimits().catch(() => []);
  const rows = DASHBOARD_LIMITS.flatMap(({ id, label }) => {
    const limit = limits.find((row) => row.id === id);
    const window = limit?.windows[0];
    const remaining = limit ? quotaBalance(limit.source, window) : null;
    if (!remaining || !limit || !window) return [];
    return [{ id, label, remaining, detail: `${window.label} · ${LIMIT_SOURCE_TEXT[limit.source]}` }];
  });
  return (
    <section aria-labelledby="resources" className={PANEL}>
      <h2 id="resources" className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5 text-sm font-semibold">
        <Cpu size={ICON_SIZE} aria-hidden="true" className="text-muted" /> GPU & hạn mức AI
      </h2>
      {rows.length > 0 && (
        <dl className="divide-y divide-white/10 px-4">
          {rows.map(({ id, label, remaining, detail }) => (
            <div key={id} className="py-2 text-sm" title={detail}>
              <div className="flex justify-between gap-2"><dt>{label}</dt><dd className="font-medium tabular-nums">{remaining}</dd></div>
              <p className="truncate text-xs text-muted">{detail}</p>
            </div>
          ))}
        </dl>
      )}
      <Link href="/studio/resources" className={`${ROW_LINK} border-t border-white/10 px-4 py-2.5`}>
        Chi phí & hạn mức <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
      </Link>
    </section>
  );
}
