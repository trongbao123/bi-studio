import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ApprovalRow } from "@/components/crew/approval-row";
import { crewNow } from "@/lib/crew/queries";
import { DEPARTMENT_LABEL, roleById } from "@/lib/crew/roster";
import { needsReconnect } from "@/lib/youtube";

export const metadata: Metadata = { title: "Điều phối sản xuất" };

/** Hai kênh đang chạy (spec §1) — dùng để kiểm "Kết nối lại YouTube" (scope `yt-analytics.readonly`, spec §9). */
const CHANNELS = [
  { key: "lich-su", label: "Sử Ký Kể Chuyện" },
  { key: "chuyen-doi", label: "Chuyện Đời Lắng Đọng" },
] as const;

export default function StudioCommandCenterPage() {
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Đoàn phim" title="Điều phối sản xuất" description="Ai đang làm gì, video nào cần chủ kênh xem tay, đoàn đang nghẽn ở đâu." />
      <nav aria-label="Đoàn phim" className="flex flex-wrap gap-2 text-sm">
        <Link href="/videos?loc=running" className="btn-secondary">Xem tiến trình video</Link>
        <Link href="/studio/crew" className="btn-secondary">Nhân sự AI</Link>
        <Link href="/studio/gpu" className="btn-secondary">GPU Center</Link>
        <Link href="/studio/workflow" className="btn-secondary">Cài đặt quy trình</Link>
        <Link href="/studio/lessons" className="btn-secondary">Sổ kinh nghiệm</Link>
        {Object.entries(DEPARTMENT_LABEL).map(([id, label]) => (
          <Link key={id} href={`/studio/room/${id}`} className="btn-secondary">{label}</Link>
        ))}
      </nav>
      <Suspense fallback={<p className="text-sm text-muted">Đang tải…</p>}>
        <Reconnect />
      </Suspense>
      <Suspense fallback={<p className="text-sm text-muted">Đang tải…</p>}>
        <Blocks />
      </Suspense>
    </div>
  );
}

async function Reconnect() {
  await connection();
  const flags = await Promise.all(CHANNELS.map((c) => needsReconnect(c.key)));
  const stale = CHANNELS.filter((_, i) => flags[i]);
  if (stale.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-gold">
      <AlertTriangle size={16} className="shrink-0" />
      {stale.map((c) => (
        <a key={c.key} href={`/api/youtube/connect?channel=${c.key}`} className="underline hover:no-underline">
          Kết nối lại YouTube — {c.label}
        </a>
      ))}
    </div>
  );
}

async function Blocks() {
  await connection();
  const now = await crewNow();

  return (
    <div className="space-y-8">
      {now.quotaWarnings.length > 0 && (
        <div className="space-y-2">
          {now.quotaWarnings.map((warning) => (
            <p key={warning} className="flex items-center gap-2 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
              <AlertTriangle size={16} className="shrink-0" /> {warning}
            </p>
          ))}
        </div>
      )}

      <section aria-labelledby="running" className="space-y-4">
        <h2 id="running" className="text-lg font-semibold">
          Đang làm theo vai
        </h2>
        {/* Hàng chờ luôn hiện, không phụ thuộc có vai nào đang chạy hay không (review round 1: trước đó chỉ hiện khi running rỗng). */}
        <p className="text-sm text-muted">Hàng chờ: {now.queuedVideos} video.</p>
        {now.running.length === 0 ? (
          <p className="text-sm text-muted">Không có vai nào đang chạy.</p>
        ) : (
          <ul className="glass reveal divide-y divide-border overflow-hidden rounded-2xl">
            {now.running.map((job) => (
              <li key={job.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="flex items-center gap-2.5">
                  <Loader2 size={14} className="animate-spin text-accent-2" />
                  <Link href={`/studio/crew/${job.role}`} className="font-medium hover:text-gold hover:underline">
                    {roleById(job.role).title}
                  </Link>
                </span>
                {job.videoId && (
                  <Link href={`/videos/${job.videoId}`} className="text-right text-gold underline">
                    Xem tiến trình video #{job.videoId}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="approval" className="space-y-4">
        <h2 id="approval" className="text-lg font-semibold">
          Chờ duyệt
          {now.held.held > 0 && <span className="text-sm font-normal text-muted"> · {now.held.held} giữ lại</span>}
          {now.held.reject > 0 && <span className="text-sm font-normal text-muted"> · {now.held.reject} không nghiệm thu</span>}
        </h2>
        {now.awaitingApproval.length === 0 ? (
          <p className="text-sm text-muted">Không có video nào chờ duyệt.</p>
        ) : (
          <ul className="glass reveal divide-y divide-border overflow-hidden rounded-2xl">
            {now.awaitingApproval.map((video) => (
              <ApprovalRow key={video.id} video={video} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="bottleneck" className="space-y-4">
        <h2 id="bottleneck" className="text-lg font-semibold">
          Nút thắt tuần
        </h2>
        <div className="glass reveal grid grid-cols-1 gap-4 rounded-2xl p-5 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted">Vai tổng thời gian lớn nhất (7 ngày)</p>
            <p className="mt-1 text-lg font-semibold">{now.stats.bottleneck ? roleById(now.stats.bottleneck).title : "Chưa đủ dữ liệu"}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Tỉ lệ chưa QC AI (7 ngày)</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{(now.stats.aiQcSkipRate * 100).toFixed(0)}%</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="brief" className="space-y-4">
        <h2 id="brief" className="text-lg font-semibold">
          Bản tin ngày
        </h2>
        {now.brief ? (
          <div className="glass reveal whitespace-pre-line rounded-2xl p-5 text-sm leading-relaxed">{now.brief}</div>
        ) : (
          <p className="text-sm text-muted">Chưa có bản tin hôm nay.</p>
        )}
      </section>
    </div>
  );
}
