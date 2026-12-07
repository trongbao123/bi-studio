import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Activity, AlertCircle, ArrowRight, ArrowUpRight, CircleCheck, Clapperboard, Clock3, Cpu, GitFork } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { roleById } from "@/lib/crew/roster";
import { LIMIT_SOURCE_TEXT, quotaBalance } from "@/lib/limits";
import { loadLimits } from "@/lib/limits-data";
import { studioBottleneck, studioProduction } from "@/lib/studio-command";
import { needsReconnect } from "@/lib/youtube";

export const metadata: Metadata = { title: "Điều phối sản xuất" };

const ICON_SIZE = 16;
const SMALL_ICON_SIZE = 13;

type StudioSnapshot = Awaited<ReturnType<typeof studioProduction>>;
type FilmPreview = StudioSnapshot["production"];
type StudioFilm = FilmPreview["films"][number];

/** Hộp số liệu dùng chung cho tấm thẻ và dòng danh sách; đổi màu theo `tone`, chữ đủ lớn để chủ kênh đọc nhanh trên điện thoại. */
const TONE_TEXT: Record<string, string> = { neutral: "text-foreground", active: "text-accent-2", waiting: "text-gold", danger: "text-danger" };
const PANEL = "card !p-0 overflow-hidden";
const PANEL_HEAD = "flex min-h-11 items-center justify-between gap-3 border-b border-border px-4";
const ROW_LINK = "flex items-center gap-1.5 text-xs text-muted hover:text-foreground";
const EMPTY = "px-4 py-8 text-center text-sm text-muted";

export default function StudioCommandCenterPage() {
  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        eyebrow="Trung tâm điều phối"
        title="Điều phối sản xuất"
        description="Nhìn một lượt: cái gì đang chạy, cái gì kẹt, cái gì cần mình duyệt."
        actions={
          <Link href="/studio/pipeline" className="btn-secondary inline-flex items-center gap-2">
            <GitFork size={ICON_SIZE} aria-hidden="true" /> Dây chuyền sản xuất <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
          </Link>
        }
      />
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
          <Link key={label} href={href} className="lift reveal card !p-4" style={{ "--i": index } as React.CSSProperties}>
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <Icon size={SMALL_ICON_SIZE} aria-hidden="true" className={TONE_TEXT[active]} /> {label}
            </span>
            <span className="mt-2 flex items-baseline gap-2">
              <b className={`tabular text-3xl font-extrabold tracking-tight ${TONE_TEXT[active]}`}>{count}</b>
              {detail && <small className="text-xs text-muted">{detail}</small>}
            </span>
          </Link>
        );
      })}
    </section>
  );
}

function PanelHeading({ id, title, href, link }: { id: string; title: string; href: string; link: string }) {
  return (
    <header className={PANEL_HEAD}>
      <h2 id={id} className="text-sm font-semibold">{title}</h2>
      <Link href={href} className={ROW_LINK}>{link} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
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
        <Link href="/videos" className="flex items-center gap-1.5 border-t border-border px-4 py-2.5 text-xs text-muted hover:text-foreground">
          Còn phim khác · Xem tất cả video <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}

function FilmRow({ film }: { film: StudioFilm }) {
  const { progress, label } = film.stage;
  const active = isActive(film);
  return (
    <li data-active={active} className="flex flex-wrap items-center gap-3 px-4 py-3 data-[active=true]:bg-accent-2/5 sm:gap-4">
      <div className="min-w-0 flex-1 basis-40">
        <Link href={`/videos/${film.id}`} className="block truncate text-sm font-semibold hover:underline">{film.title}</Link>
        <p className="mt-0.5 truncate text-xs text-muted">
          <Link href={`/series/${film.projectId}`} className="hover:underline">{film.projectTitle}</Link>
          {film.projectTitle !== channelName(film.channel) && <> · {channelName(film.channel)}</>}
        </p>
      </div>
      <span className={`chip ${active ? "chip-run" : "chip-idle"} shrink-0`}>{label}</span>
      {progress ? (
        <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-accent-2">
          <progress max={progress.total} value={progress.done} aria-label={label} className="h-1.5 w-14 overflow-hidden rounded-full [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-white/10 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-accent-2" />
          <span>{progress.done}/{progress.total}</span>
        </div>
      ) : <span className="shrink-0 text-xs text-muted" title="Chưa có tiến độ đo được">—</span>}
      <Link href={`/videos/${film.id}`} aria-label={`Mở tiến trình ${film.title}`} className="icon-btn shrink-0 !h-8 !w-8">
        <ArrowUpRight size={ICON_SIZE} aria-hidden="true" />
      </Link>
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
        <Link href="/studio/inbox" className="flex items-center gap-1.5 border-t border-border px-4 py-2.5 text-xs text-muted hover:text-foreground">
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
    <li className="px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className={`chip ${needsReview ? "chip-warn" : "chip-bad"}`}>{film.stage.label}</span>
        <Link href={href} aria-label={`${needsReview ? "Mở hàng duyệt cho" : "Xem lỗi của"} ${film.title}`} className="icon-btn !h-8 !w-8">
          <ArrowRight size={ICON_SIZE} aria-hidden="true" />
        </Link>
      </div>
      <Link href={`/videos/${film.id}`} className="mt-1.5 block truncate text-sm font-semibold hover:underline">{film.title}</Link>
      <p className="truncate text-xs text-muted"><Link href={`/series/${film.projectId}`} className="hover:underline">{film.projectTitle}</Link></p>
      {problem && <p className="mt-1 line-clamp-2 text-xs text-danger">{problem}</p>}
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
      <PanelHeading id="activity-title" title="Hoạt động đang chạy" href="/studio/tasks" link="Công việc" />
      {jobs.length ? (
        <ul className="divide-y divide-border">
          {jobs.map((job) => (
            <li key={job.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-jade/15 text-jade"><Activity size={SMALL_ICON_SIZE} aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-1.5">
                  <Link href={`/studio/crew/${job.role}`} className="text-sm font-semibold hover:underline">{roleById(job.role).title}</Link>
                  <span className="text-xs text-muted">{job.model ?? "Chưa ghi nhận model"}</span>
                </div>
                {job.summary && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{job.summary}</p>}
              </div>
              <Link href={`/videos/${job.filmId}`} className={`${ROW_LINK} shrink-0`}>{job.filmTitle} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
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
  return (
    <section aria-labelledby="bottleneck" className={PANEL}>
      <h2 id="bottleneck" className="flex items-center gap-2 text-sm font-semibold px-4 py-3 border-b border-border">
        <Clock3 size={ICON_SIZE} aria-hidden="true" className="text-muted" /> Nút thắt 7 ngày
      </h2>
      {measured ? (
        <div className="px-4 py-3">
          <Link href={`/studio/crew/${measured.role}`} className="flex items-center gap-1.5 text-sm font-semibold hover:underline">
            {roleById(measured.role).title} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
          </Link>
          <p className="mt-1 text-xs text-muted">{measured.measuredJobs} lượt đã đo · {measured.meanMinutes.toFixed(1)} phút/lượt</p>
        </div>
      ) : <p className={EMPTY}>Chưa có số liệu thời gian.</p>}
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
  return (
    <section aria-labelledby="resources" className={PANEL}>
      <h2 id="resources" className="flex items-center gap-2 text-sm font-semibold px-4 py-3 border-b border-border">
        <Cpu size={ICON_SIZE} aria-hidden="true" className="text-muted" /> GPU & hạn mức AI
      </h2>
      <dl className="divide-y divide-border px-4">
        {DASHBOARD_LIMITS.map(({ id, label }) => {
          const limit = limits.find((row) => row.id === id);
          const window = limit?.windows[0];
          const remaining = limit ? quotaBalance(limit.source, window) : null;
          return (
            <div key={id} className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-0.5 py-2.5 text-sm">
              <dt>{label}</dt>
              <dd className={`text-right tabular-nums ${remaining ? "font-semibold text-foreground" : "text-muted"}`}>{remaining ?? "Chưa có số liệu"}</dd>
              {remaining && limit && window && (
                <dd className="col-span-2 text-xs text-muted">
                  {window.label} · {LIMIT_SOURCE_TEXT[limit.source]}
                  {limit.asOf && <> · <time dateTime={limit.asOf}>{new Date(limit.asOf).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time></>}
                </dd>
              )}
            </div>
          );
        })}
        <div className="grid grid-cols-[1fr_auto] py-2.5 text-sm"><dt>Gemini CLI</dt><dd className="text-right text-muted">Chưa có số liệu</dd></div>
      </dl>
      <Link href="/studio/resources" className="flex items-center gap-1.5 border-t border-border px-4 py-2.5 text-xs text-muted hover:text-foreground">
        Chi phí & hạn mức <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
      </Link>
    </section>
  );
}
