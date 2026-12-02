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
import styles from "./dashboard.module.css";

export const metadata: Metadata = { title: "Điều phối sản xuất" };

const ICON_SIZE = 16;
const SMALL_ICON_SIZE = 13;

type StudioSnapshot = Awaited<ReturnType<typeof studioProduction>>;
type StudioFilm = StudioSnapshot["films"][number];

export default function StudioCommandCenterPage() {
  return (
    <div className={styles.dashboard}>
      <header className={styles.pageHeader}>
        <h1>Điều phối sản xuất</h1>
        <Link href="/studio/pipeline" className={styles.pipelineLink}>
          <GitFork size={ICON_SIZE} aria-hidden="true" /> Dây chuyền sản xuất <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
        </Link>
      </header>
      <Suspense fallback={null}><Reconnect /></Suspense>
      <Suspense fallback={<p role="status" className={styles.empty}>Đang tải tiến độ sản xuất…</p>}>
        <Workspace>
          <Suspense fallback={<p role="status" className={styles.empty}>Đang tải nút thắt…</p>}><Bottleneck /></Suspense>
          <Suspense fallback={<p role="status" className={styles.empty}>Đang đọc hạn mức…</p>}><Resources /></Suspense>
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
    <div className={styles.notice}>
      <AlertCircle size={ICON_SIZE} aria-hidden="true" />
      {disconnected.map((channel) => (
        <a key={channel} href={`/api/youtube/connect?channel=${channel}`}>Kết nối lại YouTube · {channelName(channel)}</a>
      ))}
    </div>
  );
}

function needsAction(film: StudioFilm) {
  return film.waiting || film.status === "held" || film.status === "failed" || film.uploadStatus === "failed";
}

function isActive(film: StudioFilm) {
  return film.status === "rendering" || film.uploadStatus === "uploading";
}

async function Workspace({ children }: { children: ReactNode }) {
  const { totals, films } = await studioProduction(await viewChannel());
  const queue = films.filter(needsAction);
  const production = films.filter((film) => !needsAction(film))
    .sort((first, second) => Number(isActive(second)) - Number(isActive(first)));
  return (
    <>
      <DashboardMetrics totals={totals} />
      <div className={styles.workspace}>
        <div className={styles.primaryColumn}>
          <ProductionTable films={production} />
          <CrewActivity films={films} />
        </div>
        <aside className={styles.secondaryColumn} aria-label="Hàng xử lý và hạn mức">
          <ActionQueue films={queue} />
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
    <section aria-label="Tổng quan sản xuất" className={styles.metrics}>
      {metrics.map(({ label, count, icon: Icon, href, tone, detail }) => (
        <Link key={label} href={href} data-tone={count > 0 ? tone : "neutral"} className={styles.metric}>
          <span className={styles.metricLabel}><Icon size={SMALL_ICON_SIZE} aria-hidden="true" /> {label}</span>
          <span className={styles.metricValue}>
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
    <header className={styles.panelHeading}>
      <h2 id={id}>{title}</h2>
      <Link href={href}>{link} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
    </header>
  );
}

function ProductionTable({ films }: { films: StudioFilm[] }) {
  return (
    <section id="production" aria-labelledby="production-title" className={styles.panel}>
      <PanelHeading id="production-title" title="Dây chuyền sản xuất" href="/videos" link="Tất cả video" />
      {films.length ? (
        <table className={styles.productionTable}>
          <thead><tr><th scope="col">Phim / Dự án</th><th scope="col">Công đoạn</th><th scope="col">Tiến độ</th><th scope="col"><span className="sr-only">Mở tiến trình</span></th></tr></thead>
          <tbody>{films.map((film) => <FilmRow key={film.id} film={film} />)}</tbody>
        </table>
      ) : <p className={styles.empty}>Chưa có phim đang dựng hoặc xếp lịch dựng.</p>}
    </section>
  );
}

function FilmRow({ film }: { film: StudioFilm }) {
  const { progress, label } = film.stage;
  const active = isActive(film);
  return (
    <tr className={styles.filmRow} data-active={active}>
      <td className={styles.filmCell}>
        <Link href={`/videos/${film.id}`} className={styles.filmTitle}>{film.title}</Link>
        <p className={styles.filmContext}>
          <Link href={`/series/${film.projectId}`}>{film.projectTitle}</Link> <span aria-hidden="true">·</span> {channelName(film.channel)}
        </p>
      </td>
      <td className={styles.stageCell}><span className={styles.stage} data-tone={active ? "active" : "neutral"}>{label}</span></td>
      <td className={styles.progressCell}>
        {progress ? <div className={styles.progress}>
          <progress max={progress.total} value={progress.done} aria-label={label} />
          <span>{progress.done}/{progress.total}</span>
        </div> : <span className={styles.unmeasured} title="Chưa có tiến độ đo được">—</span>}
      </td>
      <td className={styles.openCell}>
        <Link href={`/videos/${film.id}`} aria-label={`Mở tiến trình ${film.title}`}><ArrowUpRight size={ICON_SIZE} aria-hidden="true" /></Link>
      </td>
    </tr>
  );
}

function ActionQueue({ films }: { films: StudioFilm[] }) {
  return (
    <section aria-labelledby="queue-title" className={styles.panel}>
      <PanelHeading id="queue-title" title="Hàng cần xử lý" href="/studio/approvals" link="Hàng duyệt" />
      {films.length ? (
        <ul className={styles.list}>{films.map((film) => <QueueRow key={film.id} film={film} />)}</ul>
      ) : <p className={styles.empty}>Chưa có bản dựng cần quyết định.</p>}
    </section>
  );
}

function QueueRow({ film }: { film: StudioFilm }) {
  const needsReview = film.waiting || film.status === "held";
  const href = needsReview ? "/studio/approvals" : `/videos/${film.id}`;
  const label = film.stage.label;
  const problem = film.uploadError ?? film.error;
  return (
    <li className={styles.queueRow}>
      <div className={styles.queueTop}>
        <span className={styles.stage} data-tone={needsReview ? "waiting" : "danger"}>{label}</span>
        <Link href={href} aria-label={`${needsReview ? "Mở hàng duyệt cho" : "Xem lỗi của"} ${film.title}`} className={styles.iconLink}>
          <ArrowRight size={ICON_SIZE} aria-hidden="true" />
        </Link>
      </div>
      <Link href={`/videos/${film.id}`} className={styles.filmTitle}>{film.title}</Link>
      <p className={styles.filmContext}><Link href={`/series/${film.projectId}`}>{film.projectTitle}</Link></p>
      {problem && <p className={styles.problem}>{problem}</p>}
    </li>
  );
}

function CrewActivity({ films }: { films: StudioFilm[] }) {
  const jobs = films.flatMap((film) => film.jobs.map((job) => ({ ...job, filmId: film.id, filmTitle: film.title })))
    .sort((first, second) => second.id - first.id);
  return (
    <section aria-labelledby="activity-title" className={styles.panel}>
      <PanelHeading id="activity-title" title="Hoạt động đang chạy" href="/studio/tasks" link="Công việc" />
      {jobs.length ? (
        <ul className={styles.list}>
          {jobs.map((job) => (
            <li key={job.id} className={styles.activityRow}>
              <span className={styles.activityIcon}><Activity size={SMALL_ICON_SIZE} aria-hidden="true" /></span>
              <div className={styles.activityWork}>
                <div><Link href={`/studio/crew/${job.role}`} className={styles.filmTitle}>{roleById(job.role).title}</Link>
                  <span className={styles.activityModel}>{job.model ?? "Chưa ghi nhận model"}</span></div>
                {job.summary && <p>{job.summary}</p>}
              </div>
              <Link href={`/videos/${job.filmId}`} className={styles.activityFilm}>{job.filmTitle} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
            </li>
          ))}
        </ul>
      ) : <p className={styles.empty}>Chưa ghi nhận công việc đang chạy ở các phim này.</p>}
    </section>
  );
}

async function Bottleneck() {
  await connection();
  const measured = await studioBottleneck(await viewChannel());
  return (
    <section aria-labelledby="bottleneck" className={styles.panel}>
      <h2 id="bottleneck" className={styles.asideHeading}><Clock3 size={ICON_SIZE} aria-hidden="true" /> Nút thắt 7 ngày</h2>
      {measured ? (
        <div className={styles.bottleneckBody}>
          <Link href={`/studio/crew/${measured.role}`} className={styles.filmTitle}>{roleById(measured.role).title} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
          <p>{measured.measuredJobs} lượt đã đo · {measured.meanMinutes.toFixed(1)} phút/lượt</p>
        </div>
      ) : <p className={styles.empty}>Chưa có số liệu thời gian.</p>}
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
    <section aria-labelledby="resources" className={styles.panel}>
      <h2 id="resources" className={styles.asideHeading}><Cpu size={ICON_SIZE} aria-hidden="true" /> GPU & hạn mức AI</h2>
      <dl className={styles.resourceList}>
        {DASHBOARD_LIMITS.map(({ id, label }) => {
          const limit = limits.find((row) => row.id === id);
          const window = limit?.windows[0];
          const remaining = limit ? quotaBalance(limit.source, window) : null;
          return (
            <div key={id} className={styles.resourceRow}>
              <dt>{label}</dt><dd data-known={remaining !== null}>{remaining ?? "Chưa có số liệu"}</dd>
              {remaining && limit && window && <dd className={styles.resourceSource}>
                {window.label} · {LIMIT_SOURCE_TEXT[limit.source]}
                {limit.asOf && <> · <time dateTime={limit.asOf}>{new Date(limit.asOf).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</time></>}
              </dd>}
            </div>
          );
        })}
        <div className={styles.resourceRow}><dt>Gemini CLI</dt><dd>Chưa có số liệu</dd></div>
      </dl>
      <Link href="/studio/resources" className={styles.asideFooter}>Chi phí & hạn mức <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
    </section>
  );
}
