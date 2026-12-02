import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Activity, AlertCircle, ArrowUpRight, CircleCheck, Clapperboard, Clock3 } from "lucide-react";
import { channelName, viewChannel } from "@/lib/channel-filter";
import { crewRosterOverview } from "@/lib/crew/queries";
import { roleById } from "@/lib/crew/roster";
import { LIMIT_SOURCE_TEXT, percentUsed, type LimitWindow } from "@/lib/limits";
import { loadLimits } from "@/lib/limits-data";
import { studioProduction } from "@/lib/studio-command";
import { needsReconnect } from "@/lib/youtube";

export const metadata: Metadata = { title: "Điều phối sản xuất" };

const ICON_SIZE = 15;
const SMALL_ICON_SIZE = 12;
const PERCENT_SCALE = 100;

const PANEL = "rounded-xl border border-white/10 bg-[#121319]";

export default function StudioCommandCenterPage() {
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-balance text-3xl font-bold tracking-tight">Điều phối sản xuất</h1>
          <p className="mt-2 text-sm text-muted">Theo dõi bản dựng, công việc AI và các quyết định cần xử lý.</p>
        </div>
        <Link href="/studio/pipeline" className="btn-secondary">Mở dây chuyền <ArrowUpRight size={ICON_SIZE} aria-hidden="true" /></Link>
      </header>
      <Suspense fallback={null}><Reconnect /></Suspense>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <Suspense fallback={<p role="status" className={`${PANEL} p-4 text-sm text-muted`}>Đang tải dự án…</p>}>
          <Production />
        </Suspense>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <Suspense fallback={<p role="status" className={`${PANEL} p-4 text-sm text-muted`}>Đang tải số liệu công việc…</p>}>
            <Bottleneck />
          </Suspense>
          <Suspense fallback={<p role="status" className={`${PANEL} p-4 text-sm text-muted`}>Đang đọc hạn mức…</p>}>
            <Resources />
          </Suspense>
        </div>
      </div>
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
    <div className="flex flex-wrap gap-3 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-gold">
      <AlertCircle size={ICON_SIZE} aria-hidden="true" />
      {disconnected.map((channel) => (
        <a key={channel} href={`/api/youtube/connect?channel=${channel}`} className="underline">Kết nối lại YouTube · {channelName(channel)}</a>
      ))}
    </div>
  );
}

async function Production() {
  const channel = await viewChannel();
  const { totals, films } = await studioProduction(channel);
  const metrics = [
    { label: "Phim trong sản xuất", count: totals.films, detail: `${totals.projects} dự án`, icon: Clapperboard, href: "#production" },
    { label: "Đang dựng", count: totals.rendering, detail: "Theo dõi tiến độ", icon: Activity, href: "/studio/monitor" },
    { label: "Chờ duyệt", count: totals.approving, detail: "Xem bản xuất", icon: CircleCheck, href: "/studio/approvals" },
    { label: "Cần xử lý", count: totals.attention, detail: "Lỗi hoặc giữ lại", icon: AlertCircle, href: "/studio/tasks" },
  ];
  return (
    <div className="min-w-0 space-y-5">
      <div className="grid grid-cols-2 gap-2.5 2xl:grid-cols-4">
        {metrics.map(({ label, count, detail, icon: Icon, href }) => (
          <Link key={label} href={href} className={`${PANEL} min-w-0 p-3 hover:border-white/25 sm:p-4`}>
            <span className="flex items-center gap-2 text-xs font-medium text-muted"><Icon size={ICON_SIZE} className="shrink-0" aria-hidden="true" />{label}</span>
            <span className="mt-2 block text-2xl font-semibold tabular-nums">{count}</span>
            <span className="mt-1 block text-xs text-muted">{detail}</span>
          </Link>
        ))}
      </div>
      <section id="production" aria-labelledby="production-title" className={PANEL}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <h2 id="production-title" className="text-sm font-semibold">Tiến độ theo dự án</h2>
          <Link href="/videos" className="text-xs text-muted hover:underline">Tất cả video</Link>
        </div>
        {films.length ? (
          <ul className="divide-y divide-white/10">
            {films.map((film) => <FilmRow key={film.id} film={film} />)}
          </ul>
        ) : <p className="p-4 text-sm text-muted">Kênh này chưa có phim trong hàng sản xuất.</p>}
      </section>
    </div>
  );
}

type StudioFilm = Awaited<ReturnType<typeof studioProduction>>["films"][number];

function FilmRow({ film }: { film: StudioFilm }) {
  const { progress, label } = film.stage;
  const problem = film.uploadError ?? film.error;
  const actionHref = film.waiting || film.status === "held" ? "/studio/approvals" : `/videos/${film.id}`;
  const actionLabel = film.waiting || film.status === "held" ? "Mở hàng duyệt" : "Mở tiến trình";
  return (
    <li className="grid min-w-0 gap-3 px-4 py-3.5 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <p className="mb-1 text-xs text-muted"><Link href={`/series/${film.projectId}`} className="hover:underline">{film.projectTitle}</Link> · {channelName(film.channel)}</p>
        <h3 className="break-words text-sm font-semibold"><Link href={`/videos/${film.id}`} className="hover:text-accent-2 hover:underline">{film.title}</Link></h3>
        {problem && <p className="mt-1 line-clamp-2 break-words text-xs text-danger">{problem}</p>}
        {film.jobs.length > 0 && (
          <ul aria-label="Công việc đang chạy" className="mt-2 space-y-1">
            {film.jobs.map((job) => (
              <li key={job.id} className="break-words text-xs text-muted">
                <Link href={`/studio/crew/${job.role}`} className="font-medium text-foreground hover:underline">{roleById(job.role).title}</Link>
                {job.model ? ` · ${job.model}` : " · Chưa ghi nhận model"}
                {job.summary && ` · ${job.summary}`}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="rounded-md bg-white/5 px-2 py-1 text-xs font-medium">{label}</p>
          {progress && (
            <div className="mt-2 flex items-center gap-2 text-xs tabular-nums text-muted">
              <progress max={progress.total} value={progress.done} aria-label={label} className="h-1.5 w-20 accent-cyan-400" />
              <span>{progress.done}/{progress.total}</span>
            </div>
          )}
        </div>
        <Link href={actionHref} className="flex items-center gap-1 text-xs font-medium text-accent-2 hover:underline">
          {actionLabel} <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" />
        </Link>
      </div>
    </li>
  );
}

async function Bottleneck() {
  await connection();
  const { stats } = await crewRosterOverview();
  const role = stats.bottleneck;
  const measured = role ? stats.byRole[role] : null;
  return (
    <section aria-labelledby="bottleneck" className={`${PANEL} p-4`}>
      <h2 id="bottleneck" className="flex items-center gap-2 text-sm font-semibold"><Clock3 size={ICON_SIZE} aria-hidden="true" /> Nút thắt 7 ngày</h2>
      {role && measured ? (
        <>
          <Link href={`/studio/crew/${role}`} className="mt-3 block text-sm font-medium hover:underline">{roleById(role).title}</Link>
          <p className="mt-1 text-xs leading-relaxed text-muted">Vai có tổng thời gian cao nhất · {measured.jobs} lượt · {measured.avgMinutes.toFixed(1)} phút/lượt</p>
        </>
      ) : <p className="mt-3 text-sm text-muted">Chưa có số liệu thời gian.</p>}
    </section>
  );
}

const DASHBOARD_LIMITS = [
  { id: "kaggle", label: "Kaggle GPU" },
  { id: "claude-plan", label: "Claude" },
  { id: "chatgpt-plan", label: "Codex" },
] as const;

function remainingLabel(window: LimitWindow) {
  if (window.used != null && window.total != null && window.total > 0) {
    return `${Math.max(0, window.total - window.used).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${window.unit}`;
  }
  const used = window.percent ?? percentUsed(window.used, window.total);
  return used == null ? null : `${Math.max(0, PERCENT_SCALE - Math.round(used))}%`;
}

async function Resources() {
  await connection();
  const limits = await loadLimits().catch(() => []);
  return (
    <section aria-labelledby="resources" className={`${PANEL} p-4`}>
      <h2 id="resources" className="text-sm font-semibold">GPU & hạn mức AI</h2>
      <dl className="mt-2 divide-y divide-white/10 text-xs">
        {DASHBOARD_LIMITS.map(({ id, label }) => {
          const limit = limits.find((row) => row.id === id);
          const window = limit?.windows[0];
          const remaining = window ? remainingLabel(window) : null;
          return (
            <div key={id} className="py-2.5">
              <div className="flex justify-between gap-2"><dt>{label}</dt><dd className="text-right text-muted">{remaining ?? "Chưa có số liệu"}</dd></div>
              {remaining && limit && window && <dd className="mt-1 text-[11px] text-muted">Còn lại · {window.label} · {LIMIT_SOURCE_TEXT[limit.source]}</dd>}
            </div>
          );
        })}
        <div className="flex justify-between gap-2 py-2.5"><dt>Gemini CLI</dt><dd className="text-right text-muted">Chưa có số liệu</dd></div>
      </dl>
      <Link href="/studio/resources" className="mt-3 flex items-center gap-1 text-xs text-accent-2 hover:underline">Chi phí & hạn mức <ArrowUpRight size={SMALL_ICON_SIZE} aria-hidden="true" /></Link>
    </section>
  );
}
