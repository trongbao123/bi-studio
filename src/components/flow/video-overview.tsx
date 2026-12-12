"use client";

import { CalendarClock, CheckCircle2, ChevronRight, ExternalLink, Film, Grid2x2, History, Lock, OctagonExclamationPoint, TriangleExclamationPoint, Users } from "lucide-react";
import Link from "next/link";
import { formatSlot, type CardId, type FlowData, type Issue } from "@/lib/flow/model";
import type { FlowSummary } from "@/lib/flow/summary";
import { STATUS_LABEL } from "@/lib/flow/video-status";
import { availableVideoTools, passVerdictView, pendingCleanupView, type PendingCleanupView } from "@/lib/flow/video-tools";
import type { StatusView } from "@/lib/settings-status";
import { videoHubHref } from "@/lib/video-review";
import { StepList } from "./mobile-summary";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { VideoToolButtons, useVideoTool, VIDEO_TOOL_COPY, VideoToolResultNote } from "./video-tools";

const SCORE_MAX = 100;
const SCORE_DECIMALS = 10;
const INLINE_ICON_SIZE = 16;
const CHEVRON_SIZE = 18;
const THUMB_WIDTH = 640;
const THUMB_HEIGHT = 360;
const ICON_SIZE = 20;
const ERROR_PREVIEW_CHARS = 800;
const FIXED_BOTTOM = "calc(var(--tabbar-h, 0px) + 12px)";

/** Điểm của video, ngưỡng đạt QC và nhãn điểm kịch bản (null khi kênh không có ngưỡng hoặc chưa có điểm). */
export type VideoScores = { qc: number | null; doctor: number | null; qcPass: number; doctorVerdict: StatusView | null };

const STATUS_TONE: Record<FlowData["video"]["status"], ChipTone> = {
  queued: "idle", rendering: "run", ready: "warn", failed: "bad", published: "ok", awaiting_approval: "warn", held: "warn",
};
const STATUS_TEXT: Record<FlowData["video"]["status"], string> = {
  queued: "Chờ dựng", rendering: "Đang dựng", ready: "Chờ đăng", failed: "Lỗi dựng", published: "Đã đăng", awaiting_approval: "Chờ duyệt", held: "Đang giữ lại",
};
const ISSUE_ICON = { error: OctagonExclamationPoint, warn: TriangleExclamationPoint, info: TriangleExclamationPoint };
const ISSUE_BOX: Record<Issue["tone"], string> = {
  error: "border-rose-400/40 bg-rose-500/10",
  warn: "border-amber-400/30 bg-amber-400/[.07]",
  info: "border-sky-400/30 bg-sky-400/[.07]",
};
const REVIEW_STATUSES: readonly FlowData["video"]["status"][] = ["awaiting_approval", "held"];

type TopProps = {
  data: FlowData;
  scores: VideoScores;
  summary: FlowSummary;
  selected: CardId;
  onPick: (id: CardId) => void;
};

function videoThumb(data: FlowData) {
  return data.video.meta?.yt?.thumb ?? data.video.files["thumbnail.jpg"] ?? null;
}

function ScoreCard({ label, value, verdict }: { label: string; value: number | null; verdict: StatusView | null }) {
  return (
    <div className="min-w-0 flex-1 rounded-xl bg-white/[.04] px-3 py-2.5">
      <p className="text-sm text-muted">{label}</p>
      {value === null ? <p className="text-base text-muted">Chưa có</p> : (
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="tabular text-2xl font-extrabold">{Math.round(value * SCORE_DECIMALS) / SCORE_DECIMALS}<span className="text-base font-semibold text-muted">/{SCORE_MAX}</span></span>
          {verdict && <Chip tone={verdict.tone}>{verdict.label}</Chip>}
        </p>
      )}
    </div>
  );
}

/** Ảnh bìa + tên + trạng thái + hai điểm (QC, kịch bản) — thứ chủ kênh nhìn đầu tiên. */
function Hero({ data, scores }: Pick<TopProps, "data" | "scores">) {
  const { video, chapter } = data;
  const thumb = videoThumb(data);
  const title = video.meta?.title || `Chương ${chapter.number} · ${chapter.title}`;
  return (
    <div className="glass overflow-hidden rounded-2xl">
      <div className="aspect-video bg-black/50">
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube hoặc GitHub Release qua redirect
          <img src={thumb} alt="" width={THUMB_WIDTH} height={THUMB_HEIGHT} decoding="async" className="size-full object-cover" />
        ) : <div className="grid size-full place-items-center text-base text-muted">Chưa có thumbnail</div>}
      </div>
      <div className="space-y-3 p-4">
        <h2 className="text-xl font-bold leading-snug">{title}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={STATUS_TONE[video.status]}>{STATUS_TEXT[video.status]}</Chip>
          <Link href={`/series/${data.series.id}`} className="min-w-0 truncate text-base text-muted underline-offset-4 hover:underline">{data.series.title}</Link>
        </div>
        <div className="flex gap-3">
          <ScoreCard label="Điểm QC" value={scores.qc} verdict={passVerdictView(scores.qc, scores.qcPass)} />
          <ScoreCard label="Điểm kịch bản" value={scores.doctor} verdict={scores.doctorVerdict} />
        </div>
      </div>
    </div>
  );
}

type PendingCleanupCopy = { title: string; body: string; tool: "lifecleanup" | "liferewrite" | null };

const PENDING_CLEANUP_COPY: Record<Exclude<PendingCleanupView, "none" | "orphan">, PendingCleanupCopy> = {
  finished: { title: "Chưa xoá xong ảnh truyện cũ — chưa dựng", body: "Truyện mới đã viết xong nhưng ảnh và giọng của truyện cũ chưa dọn hết. Dọn xong video mới vào hàng dựng.", tool: "lifecleanup" },
  running: { title: "Đang viết lại — chưa dựng", body: "Truyện đang được viết lại. Chờ viết xong rồi dọn ảnh cũ; chưa có việc nào để bấm lúc này.", tool: null },
  stalled: { title: "Viết lại bị gián đoạn — chưa dựng", body: "Lượt viết lại truyện đã dừng giữa chừng (bị huỷ hoặc hết giờ) nên truyện chưa hoàn chỉnh. Viết lại truyện để chạy lại từ đầu.", tool: "liferewrite" },
};

type PendingCleanupBlockProps = { view: PendingCleanupView; status: FlowData["video"]["status"]; run: (tool: "lifecleanup" | "liferewrite") => void; pending: boolean; result: Parameters<typeof VideoToolResultNote>[0]["result"] };

/** Khối "ảnh truyện cũ chưa dọn": nút chỉ hiện khi bước tiếp theo thật sự chạy được; cờ treo trên video không dựng được chỉ là ghi chú. */
function PendingCleanupBlock({ view, status, run, pending, result }: PendingCleanupBlockProps) {
  if (view === "none") return null;
  if (view === "orphan") return (
    <details className="rounded-xl border border-border px-3 py-2 text-base text-muted">
      <summary className="min-h-10 cursor-pointer py-1.5">Ghi chú kỹ thuật</summary>
      <p className="pb-1">Cờ dọn ảnh còn treo — trạng thái {STATUS_TEXT[status]}</p>
    </details>
  );
  const copy = PENDING_CLEANUP_COPY[view];
  return (
    <div className="space-y-3 rounded-xl border border-amber-400/35 bg-amber-400/[.08] p-3">
      <p className="flex items-start gap-2 text-base font-semibold"><Lock size={ICON_SIZE} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" /> {copy.title}</p>
      <p className="text-base text-muted">{copy.body}</p>
      {copy.tool && <button type="button" disabled={pending} onClick={() => run(copy.tool!)} className="btn-secondary min-h-12 w-full !text-base">{VIDEO_TOOL_COPY[copy.tool].label}</button>}
      <VideoToolResultNote result={result} />
    </div>
  );
}

/** "Việc cần làm": khoá hàng (nếu có), lỗi/cảnh báo của flow, hoặc báo gọn rằng không có gì cần làm. */
function TodoSection({ data, summary, onPick }: Pick<TopProps, "data" | "summary" | "onPick">) {
  const locked = Boolean(data.video.meta?.slimRewriting);
  const cleanupView = pendingCleanupView({
    pendingAssetCleanup: Boolean(data.video.meta?.pendingAssetCleanup), status: data.video.status, youtubeVideoId: data.video.youtubeVideoId,
    life: data.series.narratorKind === "life", rewriteProgress: data.video.rewriteProgress,
  });
  const pendingCleanup = cleanupView !== "none";
  const { run, pending, result } = useVideoTool(data.video.id);
  const { status, error } = data.video;
  const needsReview = REVIEW_STATUSES.includes(status);
  const empty = !locked && !pendingCleanup && !needsReview && !error && summary.issues.length === 0;
  return (
    <Section title="Việc cần làm">
      {empty && <p className="flex items-center gap-2 text-base text-muted"><CheckCircle2 size={ICON_SIZE} className="shrink-0 text-emerald-300" aria-hidden="true" /> Không có việc nào cần xử lý. {summary.headline}.</p>}
      {needsReview && (
        <Link href={videoHubHref(status, data.video.id)} className="flex min-h-12 items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/[.07] px-3 py-3 text-base">
          <TriangleExclamationPoint size={ICON_SIZE} className="shrink-0 text-amber-300" aria-hidden="true" />
          <span className="min-w-0 flex-1">{status === "held" ? "QC giữ video lại — cần bạn xem rồi quyết định" : "Video chờ bạn xem và duyệt"}</span>
          <ChevronRight size={CHEVRON_SIZE} className="shrink-0 text-muted" aria-hidden="true" />
        </Link>
      )}
      <PendingCleanupBlock view={cleanupView} status={status} run={run} pending={pending} result={result} />
      {locked && !pendingCleanup && (
        <div className="space-y-3 rounded-xl border border-amber-400/35 bg-amber-400/[.08] p-3">
          <p className="flex items-start gap-2 text-base font-semibold"><Lock size={ICON_SIZE} className="mt-0.5 shrink-0 text-amber-300" aria-hidden="true" /> Đang chờ viết lại — chưa dựng</p>
          <p className="text-base text-muted">Truyện đang được viết lại nên video bị giữ. Xong truyện, video tự vào hàng dựng. Muốn dựng ngay thì bỏ khoá.</p>
          <button type="button" disabled={pending} onClick={() => run("unlock")} className="btn-secondary min-h-12 w-full !text-base">{VIDEO_TOOL_COPY.unlock.label}</button>
          <VideoToolResultNote result={result} />
        </div>
      )}
      {error && (
        <details className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-base">
          <summary className="min-h-10 cursor-pointer py-1.5 font-semibold">Lỗi gần nhất — bấm để xem chi tiết</summary>
          <p className="mt-1 whitespace-pre-wrap break-words pb-1 text-sm">{error.slice(0, ERROR_PREVIEW_CHARS)}</p>
        </details>
      )}
      {summary.issues.length > 0 && (
        <ul className="space-y-2" aria-label="Việc cần xử lý">
          {summary.issues.map((issue) => {
            const Icon = ISSUE_ICON[issue.tone];
            return (
              <li key={issue.text}>
                <button type="button" onClick={() => onPick(issue.card)} className={`flex min-h-12 w-full items-start gap-2 rounded-xl border px-3 py-3 text-left text-base ${ISSUE_BOX[issue.tone]}`}>
                  <Icon size={ICON_SIZE} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span className="line-clamp-3 min-w-0 flex-1">{issue.text}</span>
                  <ChevronRight size={CHEVRON_SIZE} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

/** Phần đầu trang chi tiết video trên điện thoại: ← quay lại, ảnh bìa + điểm, việc cần làm, các bước. */
export function VideoOverviewTop({ data, scores, summary, selected, onPick }: TopProps) {
  const { video, chapter } = data;
  return (
    <div className="space-y-4 px-4 pt-3 lg:hidden">
      <PageHeader title={`Video #${video.id} · Chương ${chapter.number}`} backHref="/videos" />
      <Hero data={data} scores={scores} />
      <TodoSection data={data} summary={summary} onPick={onPick} />
      <Section title="Các bước" aside={<span className="text-base text-muted">{summary.headline}</span>}>
        <StepList steps={summary.steps} selected={selected} onPick={onPick} />
      </Section>
    </div>
  );
}

function YoutubeSection({ data }: { data: FlowData }) {
  const { video, youtube } = data;
  const privacy = video.meta?.yt?.privacy;
  return (
    <Section title="YouTube và lịch đăng">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
        <dt className="text-muted">Kênh</dt><dd className="min-w-0 truncate">{youtube.channel ?? "Chưa nối YouTube"}</dd>
        <dt className="text-muted">Trạng thái</dt><dd>{STATUS_LABEL[video.status][0]}</dd>
        {privacy && <><dt className="text-muted">Chế độ</dt><dd>{privacy}</dd></>}
        {video.publishAt && <><dt className="text-muted">{video.youtubeVideoId ? "Đăng lúc" : "Hẹn đăng"}</dt><dd className="flex items-center gap-1.5"><CalendarClock size={INLINE_ICON_SIZE} className="shrink-0 text-muted" aria-hidden="true" />{formatSlot(video.publishAt)}</dd></>}
      </dl>
      {video.youtubeVideoId ? (
        <div className="grid grid-cols-2 gap-2">
          <a href={video.youtubeUrl ?? `https://www.youtube.com/watch?v=${video.youtubeVideoId}`} target="_blank" rel="noreferrer" className="btn-secondary inline-flex min-h-12 items-center justify-center gap-2 !text-base">Xem video <ExternalLink size={INLINE_ICON_SIZE} aria-hidden="true" /></a>
          <a href={`https://studio.youtube.com/video/${video.youtubeVideoId}/edit`} target="_blank" rel="noreferrer" className="btn-secondary inline-flex min-h-12 items-center justify-center gap-2 !text-base">YouTube Studio <ExternalLink size={INLINE_ICON_SIZE} aria-hidden="true" /></a>
        </div>
      ) : <p className="text-base text-muted">Video chưa lên YouTube.</p>}
    </Section>
  );
}

const MORE_LINKS = (id: number) => [
  { href: `/videos/${id}?tab=crew`, label: "Đoàn phim đã làm gì", icon: Users },
  { href: `/studio/pipeline/${id}`, label: "Phân cảnh", icon: Grid2x2 },
  { href: `/studio/edit/${id}`, label: "Dựng phim", icon: Film },
  { href: `/studio/tasks?task=${id}#task-detail`, label: "Lịch sử thực hiện", icon: History },
];

/** Công cụ, link duyệt, YouTube/lịch đăng, lối sang trang phụ — nằm dưới phần chi tiết bước trên điện thoại. */
export function VideoOverviewBottom({ data }: { data: FlowData }) {
  const { video, series } = data;
  const tools = availableVideoTools({
    status: video.status, uploadStatus: video.uploadStatus, youtubeVideoId: video.youtubeVideoId,
    slimRewriting: Boolean(video.meta?.slimRewriting), pendingAssetCleanup: Boolean(video.meta?.pendingAssetCleanup), rewriteProgress: video.rewriteProgress, life: series.narratorKind === "life",
  });
  return (
    <div className="space-y-4 px-4 pb-28 max-lg:order-1 lg:hidden">
      <YoutubeSection data={data} />
      <Section title="Công cụ"><VideoToolButtons videoId={video.id} tools={tools} /></Section>
      <Section title="Mở thêm">
        <ul className="divide-y divide-white/[.06]">
          {MORE_LINKS(video.id).map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-12 items-center gap-3 text-base"><Icon size={ICON_SIZE} className="shrink-0 text-muted" aria-hidden="true" /><span className="min-w-0 flex-1">{label}</span><ChevronRight size={CHEVRON_SIZE} className="shrink-0 text-muted" aria-hidden="true" /></Link>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

/** Nút chính cố định đáy (trên thanh tab) khi video đang chờ chủ kênh duyệt — đi thẳng tới tờ duyệt. */
export function ReviewStickyAction({ data }: { data: FlowData }) {
  const { video } = data;
  if (!REVIEW_STATUSES.includes(video.status)) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 z-20 px-4 lg:hidden" style={{ bottom: FIXED_BOTTOM }}>
      <Link href={videoHubHref(video.status, video.id)} className="btn-primary pointer-events-auto flex min-h-14 w-full items-center justify-center text-lg font-bold shadow-2xl">Xem và duyệt video</Link>
    </div>
  );
}
