"use client";

import { ArrowLeft, ChevronDown, ChevronUp, Maximize2, PanelRightClose, PanelRightOpen, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { rerenderAction } from "@/app/actions";
import { BrandMark } from "@/components/brand-mark";
import { ActionForm } from "@/components/action-form";
import { MAIN_ORDER, type CanvasNodeId, type Orientation, type Pos } from "@/lib/flow/layout";
import { buildFlow, formatSlot, formatTime, isStale, STATUS_LABEL, TITLES, type CardId, type CardView, type FlowData, type Issue, type NodeId } from "@/lib/flow/model";
import { useLive, useLiveVideo } from "@/lib/live/store";
import { buildSubs } from "@/lib/flow/subnodes";
import { Inspector } from "./inspector";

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
  data: FlowData;
  layout: Record<CanvasNodeId, Pos>;
  layoutH: Record<CanvasNodeId, Pos>;
  /** Vị trí node con đã lưu (khoá `sub:<id>`), theo từng hướng. */
  subLayout: Record<string, Pos>;
  subLayoutH: Record<string, Pos>;
};

export function FlowStudio(props: Props) {
  return <Studio {...props} />;
}

/** Mặc định mở thẻ đầu tiên chưa xong — thường là chỗ người dùng cần xem (Xu hướng chỉ là bối cảnh nên bỏ qua). */
function firstOpen(cards: Record<CardId, CardView>): CardId {
  return MAIN_ORDER.find((id) => id !== "trends" && cards[id].state !== "done") ?? "youtube";
}

const STATUS_CHIP: Partial<Record<FlowData["video"]["status"], string>> = {
  queued: "chip-idle",
  rendering: "chip-run",
  ready: "chip-warn",
  published: "chip-ok",
  failed: "chip-bad",
};

const ISSUE_TONE: Record<Issue["tone"], string> = {
  error: "border-red-500/40 bg-red-950/60 text-red-200",
  warn: "border-amber-500/40 bg-amber-950/50 text-amber-200",
  info: "border-sky-500/40 bg-sky-950/50 text-sky-200",
};

/** Dải "Đang kẹt / cần làm" phía trên canvas — ẩn khi không có gì. Bấm một việc để mở thẻ liên quan. */
function IssueStrip({ issues, onPick }: { issues: Issue[]; onPick: (id: CardId) => void }) {
  if (!issues.length) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 border-b border-border bg-black/30 px-5 py-2.5 text-sm backdrop-blur-md">
      <b className="shrink-0 text-zinc-300">Đang kẹt / cần làm</b>
      {issues.map((i) => (
        <button key={i.text} type="button" onClick={() => onPick(i.card)} title={i.text} className={`max-w-full truncate rounded-full border px-3 py-1 text-left ${ISSUE_TONE[i.tone]}`}>
          {i.text.slice(0, 160)}
        </button>
      ))}
    </div>
  );
}

const POLL_MS = 2000;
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
  return { data, live };
}

function Studio({ data: initial, layout, layoutH, subLayout, subLayoutH }: Props) {
  const { data, live } = useLiveFlow(initial);
  const { cards, issues: baseIssues } = useMemo(() => buildFlow(data), [data]);
  const subs = useMemo(() => buildSubs(data, cards), [data, cards]);
  const [selected, setSelected] = useState<CardId>(() => firstOpen(cards));
  const v = data.video;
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
  const issues: Issue[] = stale
    ? [{ tone: "warn", text: "Video kẹt ở \"đang render\" — job có thể đã bị huỷ, bấm Render lại", card: "video" }, ...baseIssues]
    : baseIssues;

  // Thu gọn bảng chi tiết / nhật ký để canvas rộng hơn; nhớ theo trình duyệt.
  const [panelOpen, setPanelOpen] = usePref("flow:panel", true);
  // Sơ đồ ngang (trái → phải) hay dọc; nhớ theo trình duyệt, mỗi hướng có bố cục kéo thả riêng.
  const [horizontal, setHorizontal] = usePref("flow:horizontal-v2", false);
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
    },
    [setPanelOpen],
  );

  return (
    <div className="flex h-full flex-col overflow-y-auto lg:overflow-hidden">
      <header className="glass-strong z-10 flex flex-wrap items-center gap-x-4 gap-y-3 !rounded-none !border-x-0 !border-t-0 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5">
        <div className="flex min-w-0 basis-full items-center gap-3 sm:basis-0 sm:flex-1">
          <Link href="/videos" aria-label="Về danh sách video" title="Về danh sách video" className="icon-btn shrink-0 !h-10 !w-10 border border-border">
            <ArrowLeft size={18} />
          </Link>
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element -- ảnh YouTube hoặc GitHub Release qua redirect
            <img src={thumb} alt="" width={96} height={54} decoding="async" className="hidden h-[54px] w-24 shrink-0 rounded-lg object-cover ring-1 ring-white/15 sm:block" />
          ) : (
            <Link href="/" aria-label="Về Xưởng truyện" className="hidden shrink-0 sm:block">
              <BrandMark size={40} />
            </Link>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm text-muted">
              <Link href="/videos" className="hover:text-foreground">
                Video
              </Link>
              <span className="mx-1.5 opacity-50">/</span>
              <Link href={`/series/${data.series.id}`} className="hover:text-foreground">
                {data.series.title}
              </Link>
              <span className="mx-1.5 opacity-50">/</span>#{v.id}
            </p>
            <h1 className="truncate text-lg font-bold">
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
        <span className={`chip !px-3.5 !py-1.5 !text-sm ${STATUS_CHIP[v.status] ?? "chip-idle"}`}>
          <span className={live ? "animate-pulse" : ""}>●</span> {label}
          {live && <span className="ml-1 font-normal opacity-70">· trực tiếp</span>}
        </span>
        {v.publishAt && v.status !== "failed" && (
          <span className="chip chip-idle hidden !px-3.5 !py-1.5 !text-sm sm:inline-flex">📅 {formatSlot(v.publishAt)}</span>
        )}
        {v.runUrl && (
          <a href={v.runUrl} target="_blank" className="text-sm text-muted underline hover:text-foreground">
            Log render
          </a>
        )}
        <button
          type="button"
          onClick={() => setHorizontal(!horizontal)}
          title={horizontal ? "Chuyển sơ đồ sang dọc (trên → dưới)" : "Chuyển sơ đồ sang ngang (trái → phải)"}
          className="btn-secondary !px-3.5 !py-1.5"
        >
          {horizontal ? "↕" : "↔"}
          <span className="hidden sm:inline"> {horizontal ? "Dọc" : "Ngang"}</span>
        </button>
        <button type="button" onClick={() => setResetCount((n) => n + 1)} className="btn-secondary !px-3.5 !py-1.5">
          ⤢<span className="hidden sm:inline"> Sắp xếp lại</span>
        </button>
        {(v.status === "failed" || v.status === "ready" || v.status === "queued" || stale) && (
          <ActionForm action={rerenderAction.bind(null, v.id)} submitLabel="↻ Render lại" variant="secondary" />
        )}
      </header>

      <IssueStrip issues={issues} onPick={select} />

      {/* Dưới 1024px trang cuộn dọc: canvas → chi tiết → nhật ký. Từ 1024px: canvas + nhật ký bên trái, chi tiết cố định bên phải (cuộn riêng). */}
      <div
        data-panel={panelOpen ? "open" : "closed"}
        className="flow-grid grid shrink-0 grid-cols-1 content-start lg:min-h-0 lg:flex-1 lg:shrink lg:overflow-hidden"
      >
        <div
          style={{ "--log-h": `${logH}px` } as React.CSSProperties}
          className={`area-canvas relative min-w-0 border-b border-border ${logOpen ? "h-[640px] lg:h-[calc(100dvh-120px-var(--log-h))] lg:min-h-[240px]" : "h-[640px] lg:h-full"}`}
        >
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
          <p className="pointer-events-none absolute bottom-3 left-4 text-xs text-zinc-500">Kéo để dời · ⌘/Ctrl + cuộn để zoom</p>
        </div>
        <div className="area-insp relative flex min-h-0 flex-col [&>aside]:flex-1">
          {panelOpen ? (
            <>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                title="Thu gọn bảng chi tiết"
                className="absolute right-3 top-3 z-10 hidden rounded-lg border border-border bg-card p-1.5 text-muted hover:text-foreground lg:block"
              >
                <PanelRightClose size={18} />
              </button>
              <Inspector data={data} cards={cards} selected={selected} />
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
        <section className={`area-log relative min-w-0 px-5 text-sm text-muted ${logOpen ? "py-4 lg:overflow-y-auto" : "py-2"}`}>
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
              className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-foreground"
            >
              Nhật ký {logOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
            <button
              type="button"
              onClick={() => setLogFull(true)}
              className="ml-auto flex items-center gap-1.5 text-xs text-zinc-500 hover:text-foreground"
            >
              <Maximize2 size={13} /> Xem đầy đủ
            </button>
          </div>
          <LogList lines={logLines} className={logOpen ? "" : "hidden"} />
          <LogDialog open={logFull} onClose={() => setLogFull(false)} lines={logLines} />
        </section>
      </div>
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
