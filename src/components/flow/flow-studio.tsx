"use client";

import { ArrowLeft, CalendarClock, ChevronDown, ChevronUp, Columns3, ExternalLink, Info, LayoutDashboard, Maximize2, Network, OctagonExclamationPoint, PanelRightClose, PanelRightOpen, Rows3, TriangleExclamationPoint, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { WorkspaceBackLink } from "@/components/workspace-back-link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { rerenderAction } from "@/app/actions";
import { BrandMark } from "@/components/brand-mark";
import { ActionForm } from "@/components/action-form";
import { MAIN_ORDER, type CanvasNodeId, type Orientation, type Pos } from "@/lib/flow/layout";
import { buildFlow, formatSlot, formatTime, isStale, TITLES, type CardId, type CardView, type FlowData, type Issue, type NodeId } from "@/lib/flow/model";
import { STATUS_LABEL } from "@/lib/flow/video-status";
import { useLive, useLiveVideo } from "@/lib/live/store";
import { buildSubs } from "@/lib/flow/subnodes";
import { Inspector } from "./inspector";
import { PipelineView } from "./pipeline-view";
import { summarizeFlow } from "@/lib/flow/summary";
import { STATE_COLOR } from "./nodes";
import { canQuickRerender } from "@/lib/flow/video-tools";
import { RewriteHoldNotice } from "./rewrite-hold-notice";
import { ReviewStickyAction, VideoOverviewBottom, VideoOverviewTop, type VideoScores } from "./video-overview";
import { DesktopTools } from "./desktop-tools";
import { MetadataHoldNotice } from "@/components/flow/metadata-hold-notice";
import { PanelActions } from "@/app/videos/hub-client";
import { canOwnerApprove } from "@/lib/video-review";
import { hasOwnRenderer, isFootballStory } from "@/lib/football/football-story";

/** Canvas React Flow nạp lười, chỉ ở trình duyệt: JS của @xyflow không nằm trong gói đầu trang; trong lúc chờ hiện khung xương. */
const FlowCanvas = dynamic(() => import("./flow-canvas"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-transparent" aria-busy>
      <p className="animate-pulse text-sm text-zinc-500">Đang dựng sơ đồ…</p>
    </div>
  ),
});

type Props = {
  /** Hiện đường dẫn biên tập khi video được tạo ở format RADIO. */
  radioEditor?: boolean;
  embedded?: boolean;
  data: FlowData;
  layout: Record<CanvasNodeId, Pos>;
  layoutH: Record<CanvasNodeId, Pos>;
  /** Vị trí node con đã lưu (khoá `sub:<id>`), theo từng hướng. */
  subLayout: Record<string, Pos>;
  subLayoutH: Record<string, Pos>;
  /** Điểm QC / kịch bản + ngưỡng đạt; có thì màn hẹp dùng bố cục tổng quan mới. */
  scores?: VideoScores;
  /** Id asset `long.mp4` — bản chủ kênh duyệt bằng nút Duyệt đăng ngay trên trang chi tiết. */
  longAssetId?: number | null;
};

export function FlowStudio(props: Props) {
  return <Studio {...props} />;
}

/** Mặc định mở thẻ đầu tiên chưa xong — thường là chỗ người dùng cần xem (Xu hướng chỉ là bối cảnh nên bỏ qua). */
function firstOpen(cards: Record<CardId, CardView>): CardId {
  return MAIN_ORDER.find((id) => id !== "trends" && cards[id].state !== "done") ?? "youtube";
}

/** Màu pill trạng thái video (cùng bảng màu với trạng thái thẻ trên canvas). */
const STATUS_COLOR: Record<FlowData["video"]["status"], string> = {
  queued: STATE_COLOR.wait,
  rendering: STATE_COLOR.run,
  ready: STATE_COLOR.quota,
  published: STATE_COLOR.done,
  failed: STATE_COLOR.error,
  // Task 12 (§8.4): chờ chủ kênh bấm duyệt (cùng tông "chờ" với quota) / QC giữ lại (cùng tông cần chú ý với lỗi).
  awaiting_approval: STATE_COLOR.quota,
  held: STATE_COLOR.error,
};

const ISSUE_STYLE: Record<Issue["tone"], { box: string; Icon: typeof Info }> = {
  error: { box: "border-rose-400/40 bg-rose-500/10 text-rose-100 hover:bg-rose-500/20 [&>svg]:text-rose-400", Icon: OctagonExclamationPoint },
  warn: { box: "border-amber-400/35 bg-amber-400/10 text-amber-100 hover:bg-amber-400/20 [&>svg]:text-amber-300", Icon: TriangleExclamationPoint },
  info: { box: "border-sky-400/35 bg-sky-400/10 text-sky-100 hover:bg-sky-400/20 [&>svg]:text-sky-300", Icon: Info },
};

/** Dải "Cần xử lý" phía trên canvas — ẩn khi không có gì. Mỗi việc là một chip có icon theo mức độ; bấm để mở thẻ liên quan. */
function IssueStrip({ issues, onPick }: { issues: Issue[]; onPick: (id: CardId) => void }) {
  if (!issues.length) return null;
  return (
    <div role="status" className="flex items-center gap-3 border-b border-border bg-black/25 px-4 py-2 backdrop-blur-md sm:px-5">
      <span className="flex shrink-0 items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
        Cần xử lý
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white/10 px-1.5 text-[11px] text-zinc-200">{issues.length}</span>
      </span>
      <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-0.5 [scrollbar-width:none]">
        {issues.map((i) => {
          const { box, Icon } = ISSUE_STYLE[i.tone];
          return (
            <button key={i.text} type="button" onClick={() => onPick(i.card)} title={i.text} className={`flex max-w-[min(70vw,520px)] shrink-0 items-center gap-2 rounded-full border py-1 pl-2.5 pr-3.5 text-left text-[13px] transition-colors ${box}`}>
              <Icon size={15} className="shrink-0" />
              <span className="truncate">{i.text.slice(0, 160)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const POLL_MS = 2000;
const BACK_ICON_SIZE = 20;
/** Dưới lg màn flow đổi từ sơ đồ sang tóm tắt dọc (cùng mốc `lg` của Tailwind). */
const MOBILE_QUERY = "(max-width: 1023px)";
const noopSubscribe = () => () => {};

/** 6 dòng nhật ký mới nhất của mọi bước, mới nhất trước — chạy ở thanh dưới cùng. */
/** Toàn bộ nhật ký các bước, mới nhất trước (thanh nhật ký cuộn được, hộp "Xem đầy đủ" hiện hết). */
function recentLog(d: FlowData) {
  return Object.entries(d.video.progress?.steps ?? {})
    .flatMap(([id, p]) => (p?.log ?? []).map((l) => ({ ...l, text: `${TITLES[id as NodeId]}: ${l.text}` })))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Chiều cao thanh nhật ký (desktop): mặc định = bố cục cũ; kéo mép trên để đổi, nhớ theo trình duyệt. */
const LOG_H_KEY = "flow:logH";
const LOG_H_DEFAULT = 110;
const LOG_H_MIN = 60;
const clampLogH = (h: number) => Math.round(Math.min(Math.max(h, LOG_H_MIN), Math.max(LOG_H_MIN, window.innerHeight * 0.7)));

function useLogHeight(): [number, (h: number, save?: boolean) => void] {
  const [h, setH] = useState(LOG_H_DEFAULT);
  useEffect(() => {
    try {
      const v = Number(localStorage.getItem(LOG_H_KEY));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc localStorage sau khi hydrate để server/client khớp nhau
      if (v > 0) setH(clampLogH(v));
    } catch {
      /* bỏ qua */
    }
  }, []);
  const set = useCallback((next: number, save = false) => {
    const v = clampLogH(next);
    setH(v);
    if (save)
      try {
        localStorage.setItem(LOG_H_KEY, String(v));
      } catch {
        /* bỏ qua */
      }
  }, []);
  return [h, set];
}

type LogLine = { at: string; text: string; tone?: "error" };

function LogList({ lines, className = "" }: { lines: LogLine[]; className?: string }) {
  return (
    <ul className={`space-y-1.5 ${className}`}>
      {lines.map((l, i) => (
        <li key={i} className={l.tone === "error" ? "text-red-400" : ""}>
          {l.at && <b className="mr-2 tabular-nums text-foreground">{l.at}</b>}
          {l.text}
        </li>
      ))}
    </ul>
  );
}

/** Hộp xem toàn bộ nhật ký (thẻ <dialog> gốc: Esc / bấm nền để đóng). */
function LogDialog({ open, onClose, lines }: { open: boolean; onClose: () => void; lines: LogLine[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto h-[min(85dvh,900px)] w-[min(92vw,1000px)] rounded-2xl border border-border bg-[#111115] p-0 text-sm text-muted backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Nhật ký · {lines.length} dòng</p>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-lg p-1.5 text-muted hover:bg-white/5 hover:text-foreground">
            <X size={18} />
          </button>
        </div>
        <LogList lines={lines} className="flex-1 overflow-y-auto px-5 py-4" />
      </div>
    </dialog>
  );
}

/** Video còn đang chạy (render / chờ máy nhận job / upload YouTube) thì cần cập nhật trực tiếp. */
const isLive = (d: FlowData) =>
  (d.video.status === "rendering" && !isStale(d.video)) || d.video.uploadStatus === "uploading" || (d.video.status === "queued" && !d.video.error);

/**
 * Dữ liệu màn flow cập nhật realtime qua luồng SSE dùng chung (/api/live?video=id).
 * SSE hỏng liên tục (conn = "fallback") thì quay về hỏi `/api/flow/[id]` mỗi 2s khi video đang chạy và tab đang mở.
 * Next ẩn trang đã rời bằng <Activity> → effect bị dọn, interval tự dừng.
 */
function useLiveFlow(initial: FlowData) {
  const [data, setData] = useState(initial);
  const [seen, setSeen] = useState(initial);
  const [seenPush, setSeenPush] = useState<FlowData | null>(null);
  // Server gửi dữ liệu mới (sau action revalidate) thì lấy luôn.
  if (seen !== initial) {
    setSeen(initial);
    setData(initial);
  }
  const live = isLive(data);
  const id = data.video.id;
  useLiveVideo(id);
  const { flow, conn } = useLive();
  // Bản đẩy từ SSE; bỏ qua bản cũ hơn dữ liệu đang có (vd còn sót từ lần xem trước của store dùng chung).
  if (flow && flow !== seenPush && flow.video.id === id) {
    setSeenPush(flow);
    if (flow.video.updatedAt >= data.video.updatedAt) setData(flow);
  }
  const polling = live && conn === "fallback";
  useEffect(() => {
    if (!polling) return;
    let stopped = false;
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const res = await fetch(`/api/flow/${id}`, { cache: "no-store" }).catch(() => null);
      if (!stopped && res?.ok) setData((await res.json()) as FlowData);
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [polling, id]);
  return { data, live, conn };
}

function rerenderControls({ data, stale, baseIssues }: { data: FlowData; stale: boolean; baseIssues: Issue[] }) {
  const { video, series, youtube } = data;
  const owner = { genre: series.genre, channel: youtube.channelKey };
  const slimRewriting = Boolean(video.meta?.slimRewriting);
  const football = isFootballStory(owner);
  const candidate = { ...owner, status: video.status, slimRewriting };
  const rerenderShown = canQuickRerender(candidate, stale);
  const offersRerenderAdvice = stale && !hasOwnRenderer(owner);
  const issues: Issue[] = offersRerenderAdvice
    ? [{ tone: "warn", text: "Video kẹt ở \"đang render\" — job có thể đã bị huỷ, bấm Render lại", card: "video" }, ...baseIssues]
    : baseIssues;

  return { football, rerenderShown, issues };
}

function Studio({ radioEditor, embedded = false, data: initial, layout, layoutH, subLayout, subLayoutH, scores, longAssetId = null }: Props) { // clean-scan-allow: existing render controller; only adds the Crew tab link here.
  const { data, live, conn } = useLiveFlow(initial);
  const { cards, issues: baseIssues } = useMemo(() => buildFlow(data), [data]);
  const subs = useMemo(() => buildSubs(data, cards), [data, cards]);
  const [selected, setSelected] = useState<CardId>(() => firstOpen(cards));
  const v = data.video;
  let distributionStatus = "Chưa ghi nhận loạt clip";
  if (v.meta?.companionShort) distributionStatus = "Xem trạng thái từng clip";
  else if (v.youtubeShortId) distributionStatus = "Đã có Short";
  else if (!v.youtubeVideoId) distributionStatus = "Chưa có bản đăng dài trên YouTube";
  const [label] = STATUS_LABEL[v.status] ?? ["?", "bg-zinc-700/60 text-zinc-200"];
  const logLines: LogLine[] = [
    ...recentLog(data).map((l) => ({ at: formatTime(l.at).slice(0, 5), text: l.text })),
    ...(v.status === "failed" && v.error ? [{ at: "", text: v.error.slice(0, 500), tone: "error" as const }] : []),
    { at: formatTime(v.updatedAt), text: label },
    { at: formatTime(v.createdAt), text: "Tạo video" },
  ];
  // Chỉ tính trên client (cần giờ hiện tại) để HTML server và lần hydrate đầu giống nhau.
  const onClient = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const stale = onClient && isStale(v);
  const thumb = v.meta?.yt?.thumb ?? v.files["thumbnail.jpg"] ?? null;
  const { football, rerenderShown, issues } = rerenderControls({ data, stale, baseIssues });
  const summary = summarizeFlow(cards, issues);
  const overview = !embedded && scores !== undefined;

  // Thu gọn bảng chi tiết / nhật ký để canvas rộng hơn; nhớ theo trình duyệt.
  const [panelOpen, setPanelOpen] = usePref("flow:panel", true);
  // Sơ đồ ngang (trái → phải) hay dọc; nhớ theo trình duyệt, mỗi hướng có bố cục kéo thả riêng.
  const [horizontal, setHorizontal] = usePref(embedded ? "crew-flow:horizontal" : "flow:horizontal-v2", embedded);
  // Giữ lựa chọn giữa sơ đồ phụ thuộc và danh sách bước theo trình duyệt.
  const [graph, setGraph] = usePref(embedded ? "crew-flow:graph" : "flow:graph", true);
  const orientation: Orientation = horizontal ? "h" : "v";
  const [logOpen, setLogOpen] = usePref("flow:log", true);
  const [logH, setLogH] = useLogHeight();
  const [logFull, setLogFull] = useState(false);
  // Kéo mép trên thanh nhật ký: kéo lên = nhật ký cao hơn, canvas thấp lại.
  const startDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const y0 = e.clientY;
      const h0 = logH;
      let last = h0;
      const move = (ev: PointerEvent) => {
        last = h0 + (y0 - ev.clientY);
        setLogH(last);
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        setLogH(last, true);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    },
    [logH, setLogH],
  );

  const [resetCount, setResetCount] = useState(0);
  const select = useCallback(
    (id: CardId) => {
      setSelected(id);
      setPanelOpen(true);
      if (window.matchMedia(MOBILE_QUERY).matches) requestAnimationFrame(() => document.querySelector(".area-insp")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    },
    [setPanelOpen],
  );

  return (
    <div className="flex h-full flex-col overflow-y-auto lg:overflow-hidden">
      <header className={`glass-strong z-10 flex flex-wrap items-center gap-x-4 gap-y-2.5 !rounded-none !border-x-0 !border-t-0 px-4 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-5 ${overview ? "max-lg:hidden" : ""}`}>
        <div className={`flex min-w-0 basis-full items-center gap-3 ${overview ? "" : "sm:basis-0 sm:flex-1"}`}>
          {!embedded && <WorkspaceBackLink fallbackHref="/videos" aria-label="Quay lại danh sách video" data-tip="Quay lại" className="flow-hdr-btn tip !h-12 !w-12 bg-white/[.05] max-lg:!flex max-lg:!h-12 max-lg:!w-auto max-lg:flex-row max-lg:items-center max-lg:gap-2 max-lg:px-4 max-lg:text-base max-lg:font-semibold">
            <ArrowLeft size={BACK_ICON_SIZE} /><span className="lg:hidden">Video</span>
          </WorkspaceBackLink>}
          {!embedded && (thumb ? (
            // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube hoặc GitHub Release qua redirect
            <img src={thumb} alt="" width={96} height={54} decoding="async" className="hidden h-[42px] w-[74px] shrink-0 rounded-lg object-cover ring-1 ring-white/15 shadow-[0_6px_18px_rgba(0,0,0,.45)] sm:block" />
          ) : (
            <Link href="/" aria-label="Về Xưởng truyện" className="hidden shrink-0 sm:block">
              <BrandMark size={40} />
            </Link>
          ))}
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 truncate text-xs text-muted max-lg:hidden">
              <Link href="/videos" className="hover:text-foreground">
                Video
              </Link>
              <span className="opacity-40">/</span>
              <Link href={`/series/${data.series.id}`} className="truncate hover:text-foreground">
                {data.series.title}
              </Link>
              <span className="opacity-40">/</span>
              <span className="tabular-nums">#{v.id}</span>
            </p>
            <h1 className="line-clamp-2 text-[17px] font-bold leading-6 tracking-tight max-lg:text-lg">
              {/* Bấm tiêu đề → về trang truyện. */}
              <Link
                href={`/series/${data.series.id}`}
                title={`Về trang truyện ${data.series.title}`}
                className="underline-offset-4 transition-colors hover:text-gold hover:underline"
              >
                Chương {data.chapter.number} · {data.chapter.title}
              </Link>
            </h1>
          </div>
        </div>

        <span className="fpill !px-3 !py-1 !text-[13px]" style={{ "--c": STATUS_COLOR[v.status] ?? STATE_COLOR.wait } as React.CSSProperties}>
          <span className={live ? "animate-pulse" : ""}>●</span> {label}
          {live && <span className="font-normal opacity-70">· {{
            idle: "Chưa kết nối", connecting: "Đang kết nối", open: "Trực tiếp",
            retry: "Đang kết nối lại", fallback: "Cập nhật định kỳ",
          }[conn]}</span>}
        </span>
        {v.publishAt && v.status !== "failed" && (
          <span className="hidden items-center gap-1.5 rounded-full bg-white/[.05] px-3 py-1 text-[13px] text-zinc-300 sm:inline-flex">
            <CalendarClock size={14} className="text-muted" />
            {formatSlot(v.publishAt)}
          </span>
        )}

        {radioEditor && <Link className="btn-secondary text-gold" href={`/videos/${v.id}`}>Xưởng phim</Link>}

        {/* Công cụ phụ: gom thành một nhóm icon (tooltip), chỉ một nút chính nổi màu accent. */}
        <Link href={embedded ? `/studio/tasks?task=${v.id}` : `/videos/${v.id}?tab=crew`}
          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md border border-border bg-surface-2 px-3 py-2 text-sm font-medium hover:bg-surface-3 max-lg:hidden">
          {embedded ? "Lịch sử thực thi" : "Đoàn phim"}
        </Link>
        <div role="group" aria-label="Chế độ hiển thị sơ đồ" className="flex items-center gap-1 border-l border-border pl-2 max-lg:hidden">
          <button type="button" aria-pressed={graph} aria-label="Sơ đồ chi tiết" data-tip="Sơ đồ chi tiết" onClick={() => setGraph(!graph)} className="flow-hdr-btn tip">
            <Network size={17} />
          </button>
          {graph && (
            <>
              <span className="mx-1 h-4 w-px bg-white/[.08]" />
              <button type="button" aria-pressed={!horizontal} aria-label="Sơ đồ dọc" data-tip="Sơ đồ dọc (trên → dưới)" onClick={() => setHorizontal(false)} className="flow-hdr-btn tip">
                <Rows3 size={17} />
              </button>
              <button type="button" aria-pressed={horizontal} aria-label="Sơ đồ ngang" data-tip="Sơ đồ ngang (trái → phải)" onClick={() => setHorizontal(true)} className="flow-hdr-btn tip">
                <Columns3 size={17} />
              </button>
              <button type="button" aria-label="Sắp xếp lại" data-tip="Sắp xếp lại bố cục" onClick={() => setResetCount((n) => n + 1)} className="flow-hdr-btn tip">
                <LayoutDashboard size={17} />
              </button>
            </>
          )}
          {v.runUrl && (
            <a href={v.runUrl} target="_blank" rel="noreferrer" aria-label="Log render" data-tip="Log render (GitHub)" className="flow-hdr-btn tip">
              <ExternalLink size={17} />
            </a>
          )}
        </div>
        {overview && <DesktopTools data={data} scores={scores} rerenderButtonShown={rerenderShown} />}
        {rerenderShown && (
          <ActionForm action={rerenderAction.bind(null, v.id)} submitLabel="↻ Render lại" variant="primary" />
        )}
      </header>

      {overview && canOwnerApprove(v) && (
        <div className="border-b border-border bg-surface-1 px-4 py-2.5 lg:flex lg:items-center lg:gap-3">
          <span className="text-sm text-muted max-lg:hidden">Video đang chờ chủ kênh duyệt:</span>
          <MetadataHoldNotice issues={v.meta?.metadataIssues} />
          <PanelActions key={v.id} videoId={v.id} assetId={longAssetId} thumbnailId={v.thumbnailId ?? null} metadataIssues={v.meta?.metadataIssues} canApprove={!data.series.approvalExpired} discards={football} canRerender={false} canRepublish={false} />
        </div>
      )}
      <nav aria-label="Phát hành clip dọc" className="max-lg:hidden flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-surface-1 px-4 py-2 text-sm">
        <button className="font-semibold text-accent-2 hover:underline" onClick={() => select("youtube")}>YouTube Shorts{data.youtube.channelKey === "lich-su" && " · Facebook Reels"} ↗</button>
        <span className="text-muted">{distributionStatus}</span>
        <Link className="ml-auto hover:underline" href="/studio/analytics">Thống kê phát hành →</Link>
      </nav>
      {overview && Boolean(v.meta?.slimRewriting) && <RewriteHoldNotice className="mx-4 mt-3 max-lg:hidden" />}
      <div className="max-lg:hidden"><IssueStrip issues={issues} onPick={select} /></div>
      {overview && radioEditor && <Link className="btn-secondary mx-4 mt-3 w-fit text-gold lg:hidden" href={`/videos/${v.id}`}>Xưởng phim</Link>}
      {overview && <VideoOverviewTop data={data} scores={scores} summary={summary} selected={selected} onPick={select} />}

      {/* Dưới 1024px trang cuộn dọc: canvas → chi tiết → nhật ký. Từ 1024px: canvas + nhật ký bên trái, chi tiết cố định bên phải (cuộn riêng). */}
      <div
        data-panel={panelOpen ? "open" : "closed"}
        className="flow-grid grid shrink-0 grid-cols-1 content-start lg:min-h-0 lg:flex-1 lg:shrink lg:overflow-hidden"
      >
        <div
          style={{ "--log-h": `${logH}px` } as React.CSSProperties}
          className={`area-canvas relative min-w-0 border-b border-border max-lg:hidden ${graph ? "h-[640px]" : "lg:overflow-y-auto"} ${logOpen ? "lg:h-[calc(100dvh-120px-var(--log-h))] lg:min-h-[240px]" : "lg:h-full"}`}
        >
          {graph ? (
            <>
              <FlowCanvas
                key={orientation}
                cards={cards}
                subs={subs}
                layout={horizontal ? layoutH : layout}
                subLayout={horizontal ? subLayoutH : subLayout}
                orientation={orientation}
                selected={selected}
                panelOpen={panelOpen}
                resetCount={resetCount}
                onPick={select}
              />
              <p className="pointer-events-none absolute bottom-3.5 left-1/2 hidden -translate-x-1/2 whitespace-nowrap text-[11px] text-zinc-600 md:block">Kéo để dời · ⌘/Ctrl + cuộn để zoom</p>
            </>
          ) : (
            <PipelineView cards={cards} selected={selected} onPick={select} />
          )}
        </div>
        <div className="area-insp relative flex min-h-0 flex-col [&>aside]:flex-1">
          {panelOpen ? (
            <>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                title="Thu gọn bảng chi tiết"
                className="absolute right-3 top-3 z-10 hidden rounded-lg bg-white/[.06] p-1.5 text-muted hover:bg-white/[.1] hover:text-foreground lg:block"
              >
                <PanelRightClose size={18} />
              </button>
              <Inspector data={data} cards={cards} selected={selected} subs={subs} onSelect={setSelected} />
            </>
          ) : (
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              title="Mở bảng chi tiết"
              className="flex h-full w-full flex-col items-center gap-3 border-l border-border bg-card/60 pt-4 text-muted hover:text-foreground"
            >
              <PanelRightOpen size={18} />
              <span className="text-xs font-semibold tracking-wider [writing-mode:vertical-rl]">CHI TIẾT · {cards[selected]?.title}</span>
            </button>
          )}
        </div>
        {overview && <VideoOverviewBottom data={data} />}
        <section className={`area-log relative max-lg:order-2 min-w-0 px-5 text-sm text-muted ${logOpen ? "py-4 lg:overflow-y-auto" : "py-2"}`}>
          {logOpen && (
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Kéo để đổi chiều cao nhật ký"
              title="Kéo để phóng to / thu nhỏ nhật ký"
              onPointerDown={startDrag}
              className="absolute inset-x-0 top-0 z-10 hidden h-2 -translate-y-1 cursor-row-resize touch-none hover:bg-sky-500/40 active:bg-sky-500/60 lg:block"
            />
          )}
          <div className="mb-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setLogOpen(!logOpen)}
              className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-zinc-400 hover:text-foreground"
            >
              Nhật ký {logOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
            <button
              type="button"
              onClick={() => setLogFull(true)}
              className="ml-auto flex min-h-11 items-center gap-1.5 text-sm text-zinc-400 hover:text-foreground"
            >
              <Maximize2 size={13} /> Xem đầy đủ
            </button>
          </div>
          <LogList lines={logLines} className={logOpen ? "max-lg:max-h-72 max-lg:overflow-y-auto max-lg:text-base" : "hidden"} />
          <LogDialog open={logFull} onClose={() => setLogFull(false)} lines={logLines} />
        </section>
      </div>
      {overview && <ReviewStickyAction data={data} />}
    </div>
  );
}

/** Tuỳ chọn hiển thị nhớ trong localStorage (lỗi / chế độ ẩn danh thì dùng mặc định). Server luôn render mặc định. */
const prefListeners = new Set<() => void>();
function readPref(key: string, initial: boolean) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? initial : v === "1";
  } catch {
    return initial;
  }
}
function usePref(key: string, initial: boolean): [boolean, (v: boolean) => void] {
  const value = useSyncExternalStore(
    (cb) => {
      prefListeners.add(cb);
      return () => prefListeners.delete(cb);
    },
    () => readPref(key, initial),
    () => initial,
  );
  const set = useCallback(
    (v: boolean) => {
      try {
        localStorage.setItem(key, v ? "1" : "0");
      } catch {
        /* bỏ qua */
      }
      prefListeners.forEach((l) => l());
    },
    [key],
  );
  return [value, set];
}
