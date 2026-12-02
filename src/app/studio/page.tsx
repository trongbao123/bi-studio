import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Activity, AlertCircle, ArrowRight, ArrowUpRight, CircleCheck, Clapperboard, Clock3, Cpu, GitFork } from "lucide-react";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { roleById } from "@/lib/crew/roster";
import { LIMIT_SOURCE_TEXT, quotaBalance } from "@/lib/limits";
import { loadLimits } from "@/lib/limits-data";
import { studioBottleneck, studioProduction } from "@/lib/studio-command";
import { needsReconnect } from "@/lib/youtube";
import "./dashboard.css";

export const metadata: Metadata = { title: "Điều phối sản xuất" };

const ICON_SIZE = 16;
const SMALL_ICON_SIZE = 13;

type StudioSnapshot = Awaited<ReturnType<typeof studioProduction>>;
type FilmPreview = StudioSnapshot["production"];
type StudioFilm = FilmPreview["films"][number];

export default function StudioCommandCenterPage() {
  return (
    <div className="studio-dashboard">
      <header className="studio-dashboard-page-header">
        <h1>Điều phối sản xuất</h1>
        <Link href="/studio/pipeline" className="studio-dashboard-pipeline-link">
          <GitFork size={ICON_SIZE} aria-hidden="true" /> Dây chuyền sản xuất <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
        </Link>
      </header>
      <Suspense fallback={null}><Reconnect /></Suspense>
      <Suspense fallback={<p role="status" className="studio-dashboard-empty">Đang tải tiến độ sản xuất…</p>}>
        <Workspace>
          <Suspense fallback={<p role="status" className="studio-dashboard-empty">Đang tải nút thắt…</p>}><Bottleneck /></Suspense>
          <Suspense fallback={<p role="status" className="studio-dashboard-empty">Đang đọc hạn mức…</p>}><Resources /></Suspense>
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
    <div className="studio-dashboard-notice">
      <AlertCircle size={ICON_SIZE} aria-hidden="true" />
      {disconnected.map((channel) => (
        <a key={channel} href={`/api/youtube/connect?channel=${channel}`}>Kết nối lại YouTube · {channelName(channel)}</a>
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
      <div className="studio-dashboard-workspace">
        <div className="studio-dashboard-primary-column">
          <ProductionTable {...production} />
          <CrewActivity films={[...production.films, ...attention.films]} />
        </div>
        <aside className="studio-dashboard-secondary-column" aria-label="Hàng xử lý và hạn mức">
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
    { label: "Chờ duyệt", count: totals.approving, icon: CircleCheck, href: "/studio/approvals", tone: "waiting" },
    { label: "Cần xử lý", count: totals.attention, icon: AlertCircle, href: "/studio/tasks", tone: "danger" },
  ];
  return (
    <section aria-label="Tổng quan sản xuất" className="studio-dashboard-metrics">
      {metrics.map(({ label, count, icon: Icon, href, tone, detail }) => (
        <Link key={label} href={href} data-tone={count > 0 ? tone : "neutral"} className="studio-dashboard-metric">
          <span className="studio-dashboard-metric-label"><Icon size={SMALL_ICON_SIZE} aria-hidden="true" /> {label}</span>
          <span className="studio-dashboard-metric-value">
            <b>{count}</b>
            {detail && <small>{detail}</small>}
          </span>
        </Link>
      ))}
    </section>
  );
}

function PanelHeading({ id, title, href, link }: { id: string; title: string; href: string; link: string }) {
  return (
    <header className="studio-dashboard-panel-heading">
      <h2 id={id}>{title}</h2>
      <Link href={href}>{link} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
    </header>
  );
}

function ProductionTable({ films, truncated }: FilmPreview) {
  return (
    <section id="production" aria-labelledby="production-title" className="studio-dashboard-panel">
      <PanelHeading id="production-title" title="Dây chuyền sản xuất" href="/videos" link="Tất cả video" />
      {films.length ? (
        <table className="studio-dashboard-production-table">
          <thead><tr><th scope="col">Phim / Dự án</th><th scope="col">Công đoạn</th><th scope="col">Tiến độ</th><th scope="col"><span className="sr-only">Mở tiến trình</span></th></tr></thead>
          <tbody>{films.map((film) => <FilmRow key={film.id} film={film} />)}</tbody>
        </table>
      ) : <p className="studio-dashboard-empty">Chưa có phim đang dựng hoặc xếp lịch dựng.</p>}
      {truncated && <Link href="/videos" className="studio-dashboard-aside-footer">Còn phim khác · Xem tất cả video <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>}
    </section>
  );
}

function FilmRow({ film }: { film: StudioFilm }) {
  const { progress, label } = film.stage;
  const active = isActive(film);
  return (
    <tr className="studio-dashboard-film-row" data-active={active}>
      <td className="studio-dashboard-film-cell">
        <Link href={`/videos/${film.id}`} className="studio-dashboard-film-title">{film.title}</Link>
        <p className="studio-dashboard-film-context">
          <Link href={`/series/${film.projectId}`}>{film.projectTitle}</Link>
          {film.projectTitle !== channelName(film.channel) && <> <span aria-hidden="true">·</span> {channelName(film.channel)}</>}
        </p>
      </td>
      <td className="studio-dashboard-stage-cell"><span className="studio-dashboard-stage" data-tone={active ? "active" : "neutral"}>{label}</span></td>
      <td className="studio-dashboard-progress-cell">
        {progress ? <div className="studio-dashboard-progress">
          <progress max={progress.total} value={progress.done} aria-label={label} />
          <span>{progress.done}/{progress.total}</span>
        </div> : <span className="studio-dashboard-unmeasured" title="Chưa có tiến độ đo được">—</span>}
      </td>
      <td className="studio-dashboard-open-cell">
        <Link href={`/videos/${film.id}`} aria-label={`Mở tiến trình ${film.title}`}><ArrowUpRight size={ICON_SIZE} aria-hidden="true" /></Link>
      </td>
    </tr>
  );
}

function ActionQueue({ films, truncated }: FilmPreview) {
  return (
    <section aria-labelledby="queue-title" className="studio-dashboard-panel">
      <PanelHeading id="queue-title" title="Hàng cần xử lý" href="/studio/approvals" link="Hàng duyệt" />
      {films.length ? (
        <ul className="studio-dashboard-list">{films.map((film) => <QueueRow key={film.id} film={film} />)}</ul>
      ) : <p className="studio-dashboard-empty">Chưa có bản dựng cần quyết định.</p>}
      {truncated && <Link href="/studio/tasks" className="studio-dashboard-aside-footer">Còn mục cần xử lý · Xem bảng công việc <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>}
    </section>
  );
}

function QueueRow({ film }: { film: StudioFilm }) {
  const needsReview = film.waiting || film.status === "held";
  const href = needsReview ? "/studio/approvals" : `/videos/${film.id}`;
  const label = film.stage.label;
  const problem = film.uploadError ?? film.error;
  return (
    <li className="studio-dashboard-queue-row">
      <div className="studio-dashboard-queue-top">
        <span className="studio-dashboard-stage" data-tone={needsReview ? "waiting" : "danger"}>{label}</span>
        <Link href={href} aria-label={`${needsReview ? "Mở hàng duyệt cho" : "Xem lỗi của"} ${film.title}`} className="studio-dashboard-icon-link">
          <ArrowRight size={ICON_SIZE} aria-hidden="true" />
        </Link>
      </div>
      <Link href={`/videos/${film.id}`} className="studio-dashboard-film-title">{film.title}</Link>
      <p className="studio-dashboard-film-context"><Link href={`/series/${film.projectId}`}>{film.projectTitle}</Link></p>
      {problem && <p className="studio-dashboard-problem">{problem}</p>}
    </li>
  );
}

function CrewActivity({ films }: { films: StudioFilm[] }) {
  // Separate preview queries can observe the same film across a status transition.
  const distinctFilms = new Map(films.map((film) => [film.id, film]));
  const jobs = [...distinctFilms.values()].flatMap((film) => film.jobs.map((job) => ({ ...job, filmId: film.id, filmTitle: film.title })))
    .sort((first, second) => second.id - first.id);
  return (
    <section aria-labelledby="activity-title" className="studio-dashboard-panel">
      <PanelHeading id="activity-title" title="Hoạt động đang chạy" href="/studio/tasks" link="Công việc" />
      {jobs.length ? (
        <ul className="studio-dashboard-list">
          {jobs.map((job) => (
            <li key={job.id} className="studio-dashboard-activity-row">
              <span className="studio-dashboard-activity-icon"><Activity size={SMALL_ICON_SIZE} aria-hidden="true" /></span>
              <div className="studio-dashboard-activity-work">
                <div><Link href={`/studio/crew/${job.role}`} className="studio-dashboard-film-title">{roleById(job.role).title}</Link>
                  <span className="studio-dashboard-activity-model">{job.model ?? "Chưa ghi nhận model"}</span></div>
                {job.summary && <p>{job.summary}</p>}
              </div>
              <Link href={`/videos/${job.filmId}`} className="studio-dashboard-activity-film">{job.filmTitle} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
            </li>
          ))}
        </ul>
      ) : <p className="studio-dashboard-empty">Chưa ghi nhận công việc đang chạy ở các phim này.</p>}
    </section>
  );
}

async function Bottleneck() {
  await connection();
  const measured = await studioBottleneck(await viewChannel());
  return (
    <section aria-labelledby="bottleneck" className="studio-dashboard-panel">
      <h2 id="bottleneck" className="studio-dashboard-aside-heading"><Clock3 size={ICON_SIZE} aria-hidden="true" /> Nút thắt 7 ngày</h2>
      {measured ? (
        <div className="studio-dashboard-bottleneck-body">
          <Link href={`/studio/crew/${measured.role}`} className="studio-dashboard-film-title">{roleById(measured.role).title} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
          <p>{measured.measuredJobs} lượt đã đo · {measured.meanMinutes.toFixed(1)} phút/lượt</p>
        </div>
      ) : <p className="studio-dashboard-empty">Chưa có số liệu thời gian.</p>}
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
    <section aria-labelledby="resources" className="studio-dashboard-panel">
      <h2 id="resources" className="studio-dashboard-aside-heading"><Cpu size={ICON_SIZE} aria-hidden="true" /> GPU & hạn mức AI</h2>
      <dl className="studio-dashboard-resource-list">
        {DASHBOARD_LIMITS.map(({ id, label }) => {
          const limit = limits.find((row) => row.id === id);
          const window = limit?.windows[0];
          const remaining = limit ? quotaBalance(limit.source, window) : null;
          return (
            <div key={id} className="studio-dashboard-resource-row">
              <dt>{label}</dt><dd data-known={remaining !== null}>{remaining ?? "Chưa có số liệu"}</dd>
              {remaining && limit && window && <dd className="studio-dashboard-resource-source">
                {window.label} · {LIMIT_SOURCE_TEXT[limit.source]}
                {limit.asOf && <> · <time dateTime={limit.asOf}>{new Date(limit.asOf).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time></>}
              </dd>}
            </div>
          );
        })}
        <div className="studio-dashboard-resource-row"><dt>Gemini CLI</dt><dd>Chưa có số liệu</dd></div>
      </dl>
      <Link href="/studio/resources" className="studio-dashboard-aside-footer">Chi phí & hạn mức <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
    </section>
  );
}
