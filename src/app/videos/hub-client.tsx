"use client";

import { CheckCheck, ListFilter, Loader2, RotateCcw, ScanSearch, Search, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { ActionState } from "@/app/actions";
import { rerenderAction, retryPublishAction } from "@/app/actions";
import { approveVideo, returnVideo } from "@/app/studio/actions";
import { bulkPublishQuestion, confirmMetadataPublish } from "@/lib/story/metadata-hold";
import { usesEnterItself } from "./keyboard-target";
import { useVideoTool, VideoToolResultNote, VIDEO_TOOL_COPY } from "@/components/flow/video-tools";
import type { VideoToolId } from "@/lib/flow/video-tools";
import { FootballDiscardConfirm } from "@/components/football-discard";
import { DISCARD_LABEL } from "@/lib/football/constants/review.constant";
import { isBulkAllowed } from "@/lib/football/edition-review";

type Selection = { ids: Set<number>; toggle: (id: number) => void; clear: () => void; selectMany: (ids: number[], isSelected: boolean) => void };

/** Bộ lọc, chế độ chọn và ô tìm trên điện thoại. */
interface Panels {
  isFilterOpen: boolean;
  toggleFilter: () => void;
  isSelecting: boolean;
  toggleSelecting: () => void;
  isFinding: boolean;
  toggleFinding: () => void;
}

const SelectionContext = createContext<Selection | null>(null);

const PanelsContext = createContext<Panels | null>(null);

/** Cỡ icon trên thanh công cụ. */
const TOOL_ICON_SIZE = 18;

function usePanels() {
  const panels = useContext(PanelsContext);
  if (!panels) throw new Error("Thiếu VideoHub bao ngoài.");

  return panels;
}

function useSelection() {
  const selection = useContext(SelectionContext);
  if (!selection) throw new Error("Thiếu VideoHub bao ngoài.");

  return selection;
}

/** Ô nhập đang có focus → phím tắt không được nuốt chữ người dùng gõ. */
function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  const isCheckbox = el instanceof HTMLInputElement && el.type === "checkbox";

  return Boolean(el && !isCheckbox && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)));
}

/** Bấm nút panel theo `data-hotkey` — phím tắt và chuột đi chung một đường, không viết thao tác thứ hai. */
function pressHotkeyButton(key: string) {
  const button = document.querySelector<HTMLButtonElement>(`[data-hotkey="${key}"]:not(:disabled)`);
  button?.click();
  return Boolean(button);
}

/**
 * Bọc danh sách video: chọn nhiều, phím tắt và thanh thao tác hàng loạt.
 * @param props - thứ tự video đang hiện, video đang mở, query lọc và video còn lỗi metadata
 * @returns danh sách kèm thanh thao tác
 */
export function VideoHub({ order, active, filterQuery, metadataPending = [], rerenderBlocked = [], republishBlocked = [], children }: { order: number[]; active: number | null; filterQuery: string; metadataPending?: readonly number[]; rerenderBlocked?: readonly number[]; republishBlocked?: readonly number[]; children: React.ReactNode }) {
  const [picked, setIds] = useState<Set<number>>(new Set());
  const router = useRouter();
  // Chỉ tính những video còn trên trang (đổi tab/trang) để thanh bulk không đếm sai.
  const ids = useMemo(() => new Set(order.filter((id) => picked.has(id))), [order, picked]);

  const open = useCallback((id: number) => {
    const params = new URLSearchParams(filterQuery);
    params.set("v", String(id));
    router.replace(`/videos?${params.toString()}`, { scroll: false });
  }, [filterQuery, router]);
  const toggle = useCallback((id: number) => setIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }), []);
  const clear = useCallback(() => setIds(new Set()), []);
  const selectMany = useCallback((many: number[], isSelected: boolean) => setIds((prev) => {
    const next = new Set(prev);
    for (const id of many) {
      if (isSelected) next.add(id); else next.delete(id);
    }

    return next;
  }), []);
  const selection = useMemo(() => ({ ids, toggle, clear, selectMany }), [ids, toggle, clear, selectMany]);
  const [isFilterOpen, setFilterOpen] = useState(false);
  const [isSelecting, setSelecting] = useState(false);
  const [isFinding, setFinding] = useState(false);
  const panels = useMemo(() => ({
    isFilterOpen, toggleFilter: () => setFilterOpen((open) => !open),
    isSelecting, toggleSelecting: () => setSelecting((on) => !on),
    isFinding, toggleFinding: () => setFinding((on) => !on),
  }), [isFilterOpen, isSelecting, isFinding]);

  useEffect(() => {
    const index = active === null ? -1 : order.indexOf(active);
    const move = (next: number) => {
      const target = order.at(Math.min(order.length - 1, Math.max(0, next)));
      if (target !== undefined) open(target);

      return target !== undefined;
    };
    const onActive = (run: (id: number) => void) => {
      if (active !== null) run(active);

      return active !== null;
    };
    const escape = () => {
      setFilterOpen(false);
      if (ids.size) clear();

      return false;
    };
    const next = () => move(index + 1);
    const previous = () => move(index - 1);
    const openProgress = ({ target }: KeyboardEvent) => {
      const isTaken = target instanceof Element && usesEnterItself(target);

      return !isTaken && onActive((id) => router.push(`/videos/${id}`));
    };
    const shortcuts = new Map<string, (event: KeyboardEvent) => boolean>([
      ["j", next], ["arrowdown", next], ["k", previous], ["arrowup", previous],
      ["x", () => onActive(toggle)],
      ["a", () => pressHotkeyButton("approve")],
      ["r", () => pressHotkeyButton("return")],
      ["enter", openProgress],
      ["escape", escape],
    ]);
    const onKey = (event: KeyboardEvent) => {
      const hasModifier = event.metaKey || event.ctrlKey || event.altKey;
      if (hasModifier || isTyping(event.target)) return;

      const isHandled = shortcuts.get(event.key.toLowerCase())?.(event) ?? false;
      if (isHandled) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, order, open, toggle, clear, ids.size, router]);

  // Dòng đang mở luôn nằm trong khung nhìn khi đi bằng J/K.
  useEffect(() => {
    if (active === null) return;
    document.querySelector(`[data-video-row="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <SelectionContext.Provider value={selection}>
      <PanelsContext.Provider value={panels}>
        <div className="vhub" data-selecting={isSelecting || ids.size > 0} data-finding={isFinding}>{children}</div>
        <div className="vhub-layer"><BulkBar metadataPending={metadataPending} rerenderBlocked={rerenderBlocked} republishBlocked={republishBlocked} /></div>
      </PanelsContext.Provider>
    </SelectionContext.Provider>
  );
}

/**
 * Nút Lọc và hộp bộ lọc; bấm một lựa chọn thì hộp đóng.
 * @param props - số bộ lọc đang bật và nội dung hộp
 * @returns nút kèm hộp
 */
export function FilterMenu({ activeCount, children }: Readonly<{ activeCount: number; children: React.ReactNode }>) {
  const { isFilterOpen, toggleFilter } = usePanels();
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isFilterOpen) return;

    const closeOnPick = ({ target }: MouseEvent) => {
      const isNode = target instanceof Element;
      const isInside = isNode && (menuRef.current?.contains(target) ?? false);
      const isToggle = isNode && target.closest(".vh-moretab") !== null;
      const isChoice = isNode && target.closest("a") !== null;
      const isDone = !isInside || isChoice;
      const shouldClose = isDone && !isToggle;
      if (shouldClose) toggleFilter();
    };
    document.addEventListener("click", closeOnPick);

    return () => document.removeEventListener("click", closeOnPick);
  }, [isFilterOpen, toggleFilter]);

  return (
    <div ref={menuRef} className="vh-filter">
      <button type="button" className="vh-btn" aria-expanded={isFilterOpen} onClick={toggleFilter}>
        <ListFilter size={TOOL_ICON_SIZE} aria-hidden="true" />Lọc{activeCount ? ` (${activeCount})` : ""}
      </button>
      {isFilterOpen && <div className="vh-pop" role="dialog" aria-label="Bộ lọc">{children}</div>}
    </div>
  );
}

/**
 * Hai nút chỉ có trên điện thoại: bật ô chọn và ô tìm.
 * @returns hai nút
 */
export function MobileToggles() {
  const { isSelecting, toggleSelecting, isFinding, toggleFinding } = usePanels();

  return (
    <>
      <button type="button" className="vh-btn vh-mobile" aria-pressed={isSelecting} onClick={toggleSelecting}>Chọn</button>
      <button type="button" className="vh-btn vh-mobile" aria-pressed={isFinding} aria-label="Tìm video" onClick={toggleFinding}>
        <Search size={TOOL_ICON_SIZE} aria-hidden="true" />
      </button>
    </>
  );
}

/**
 * Nút "Thêm" trên điện thoại: mở bộ lọc có các tab còn lại.
 * @param props - chữ trên nút và đang đứng ở tab phụ
 * @returns nút
 */
export function MoreTabButton({ label, isActive }: Readonly<{ label: string; isActive: boolean }>) {
  const { isFilterOpen, toggleFilter } = usePanels();

  return <button type="button" className="vh-moretab" aria-current={isActive ? "page" : undefined} aria-expanded={isFilterOpen} onClick={toggleFilter}>{label}</button>;
}

/** Ô chọn của một dòng/thẻ. */
export function RowCheck({ id, label }: { id: number; label: string }) {
  const { ids, toggle } = useSelection();
  return (
    <label className="vh-check" onClick={(event) => event.stopPropagation()}>
      <input type="checkbox" checked={ids.has(id)} onChange={() => toggle(id)} aria-label={`Chọn ${label}`} />
    </label>
  );
}

/** Ô chọn cả một khối. */
export function SelectAll({ ids: visible, label }: { ids: number[]; label: string }) {
  const { ids, selectMany } = useSelection();
  const checked = visible.length > 0 && visible.every((id) => ids.has(id));

  return (
    <label className="vh-check">
      <input type="checkbox" checked={checked} aria-label={`Chọn cả khối ${label}`} onChange={() => selectMany(visible, !checked)} />
    </label>
  );
}

/** Chạy cùng một action cho nhiều video, tuần tự (mỗi lượt render/đăng là một workflow, không dồn song song). */
async function runEach(ids: number[], run: (id: number) => Promise<ActionState>) {
  let ok = 0;
  const errors: string[] = [];
  for (const id of ids) {
    const result = await run(id);
    if (result.error) errors.push(`#${id}: ${result.error}`); else ok += 1;
  }
  return { ok, errors };
}

/**
 * Thanh nổi khi chọn ≥1 video: render lại / đăng lại hàng loạt. Duyệt KHÔNG làm hàng loạt — duyệt cần xem bản xuất.
 * @param props - video còn lỗi metadata trên trang
 * @returns thanh thao tác, null khi không chọn và không có kết quả
 */
function BulkBar({ metadataPending, rerenderBlocked, republishBlocked }: { metadataPending: readonly number[]; rerenderBlocked: readonly number[]; republishBlocked: readonly number[] }) {
  const { ids, clear } = useSelection();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const count = ids.size;
  if (!count && !message) return null;

  const run = (label: string, action: (id: number) => Promise<ActionState>, question = `${label} ${count} video?`) => {
    if (!window.confirm(question)) return;
    startTransition(async () => {
      const { ok, errors } = await runEach([...ids], action);
      setMessage(`${label}: ${ok}/${count} video.${errors.length ? ` Lỗi — ${errors.slice(0, 3).join("; ")}` : ""}`);
      clear();
      router.refresh();
    });
  };

  const republishQuestion = () => {
    const selected = [...ids];
    const pendingIds = new Set(metadataPending);

    return bulkPublishQuestion(selected, pendingIds);
  };

  const selected = [...ids];
  const offersRerender = isBulkAllowed({ selected, blocked: rerenderBlocked });
  const offersRepublish = isBulkAllowed({ selected, blocked: republishBlocked });

  return (
    <div role="toolbar" aria-label="Thao tác hàng loạt" className="vh-bulk">
      {count ? (
        <>
          <b>{count} chọn</b>
          {offersRerender && <button type="button" disabled={pending} onClick={() => run("Dựng lại", rerenderAction)} className="vh-btn">
            {pending ? <Loader2 size={TOOL_ICON_SIZE} className="animate-spin" aria-hidden="true" /> : <RotateCcw size={TOOL_ICON_SIZE} aria-hidden="true" />} Dựng lại
          </button>}
          {offersRepublish && <button type="button" disabled={pending} onClick={() => run("Đăng lại", retryPublishAction, republishQuestion())} className="vh-btn">
            <Send size={TOOL_ICON_SIZE} aria-hidden="true" /> Đăng lại
          </button>}
          <button type="button" onClick={clear} className="vh-btn" aria-label="Bỏ chọn (Esc)" title="Bỏ chọn (Esc)">
            <X size={TOOL_ICON_SIZE} aria-hidden="true" />
          </button>
        </>
      ) : (
        <>
          <CheckCheck size={TOOL_ICON_SIZE} aria-hidden="true" />
          <span role="status">{message}</span>
          <button type="button" onClick={() => setMessage(null)} className="vh-btn" aria-label="Đóng"><X size={TOOL_ICON_SIZE} aria-hidden="true" /></button>
        </>
      )}
    </div>
  );
}

/**
 * Dưới lg thanh thao tác ghim ở đáy tờ chi tiết: Duyệt/Trả về luôn trong tầm ngón cái, không phải cuộn tìm.
 * `!mb-0`: cha có `space-y-*` cộng margin-bottom vào phần tử fixed, đẩy thanh lên khỏi đáy và để lộ chữ giữa thanh và tab bar.
 */
const ACTIONS_BAR = "vh-actionbar space-y-2 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-[var(--tabbar-h)] max-lg:!mb-0 max-lg:z-10 max-lg:border-t max-lg:border-border max-lg:bg-[#0d0f17] max-lg:px-4 max-lg:pt-3 max-lg:pb-3";
const ACTION_BUTTON = "inline-flex items-center justify-center gap-1.5 whitespace-nowrap !px-3 !py-1.5 text-sm max-lg:!min-h-12 max-lg:flex-1 max-lg:!text-base";

const ICON_ONLY_MOBILE = "max-lg:!w-12 max-lg:!flex-none max-lg:!px-0";

type PanelActionProps = {
  videoId: number;
  canApprove: boolean;
  assetId: number | null;
  thumbnailId?: number | null;
  canRerender: boolean;
  canRepublish: boolean;
  /** Video chờ duyệt/giữ lại và chưa đăng: chạy lại riêng bước chấm QC. */
  canRequc?: boolean;
  /** Dựng lại là việc chính (video lỗi): nút nổi bật. */
  isRerenderMain?: boolean;
  metadataIssues?: readonly string[] | null;
  discards?: boolean;
};

/**
 * Nút hành động trong panel phải. `data-hotkey` để phím A/R bấm đúng nút này. Người gọi đặt `key={videoId}` để đổi video là reset form.
 * @param props - video, các việc được phép và lỗi metadata còn lại
 * @returns cụm nút, null khi không có việc
 */
export function PanelActions({ videoId, canApprove, assetId, thumbnailId = null, canRerender, canRepublish, canRequc = false, isRerenderMain = false, metadataIssues, discards = false }: PanelActionProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionState>({});
  const [returning, setReturning] = useState(false);
  const requc = useVideoTool(videoId);

  const act = (run: () => Promise<ActionState>) => startTransition(async () => {
    const next = await run();
    setResult(next);
    if (next.ok) router.refresh();
  });

  const publish = (run: () => Promise<ActionState>) => {
    if (confirmMetadataPublish(metadataIssues, (message) => window.confirm(message))) act(run);
  };

  const offersReturn = canApprove || discards;
  const offered = [offersReturn, canRerender, canRepublish, canRequc];
  const hasAction = offered.some(Boolean);
  if (!hasAction) return null;

  const returnLabel = discards ? DISCARD_LABEL : "Trả về";
  const showsNoteForm = returning && !discards;
  const showsDiscard = returning && discards;

  return (
    <div className={ACTIONS_BAR}>
      <div className="vh-actionrow flex gap-2 lg:flex-wrap">
        {canApprove && (
          <button type="button" data-hotkey="approve" disabled={pending || !assetId} onClick={() => publish(() => approveVideo({ videoId, reviewedAssetId: assetId, reviewedThumbnailId: thumbnailId }))}
            title={assetId ? "Duyệt đăng (A)" : "Chưa có bản xuất long.mp4"} className={`btn-primary ${ACTION_BUTTON}`}>
            Duyệt đăng <kbd className="rounded bg-black/25 px-1 text-xs max-lg:hidden">A</kbd>
          </button>
        )}
        {offersReturn && (
          <button type="button" data-hotkey="return" disabled={pending} aria-expanded={returning} onClick={() => setReturning((v) => !v)}
            className={`${discards && !canApprove ? "btn-primary" : "btn-secondary"} ${ACTION_BUTTON}`}>
            {returnLabel} <kbd className="rounded bg-white/10 px-1 text-xs max-lg:hidden">R</kbd>
          </button>
        )}
        {canRerender && (
          <button type="button" disabled={pending} onClick={() => window.confirm("Dựng lại video này?") && act(() => rerenderAction(videoId))}
            aria-label="Dựng lại" title="Dựng lại" className={`${isRerenderMain ? "btn-primary" : "btn-secondary"} ${ACTION_BUTTON} ${canApprove ? ICON_ONLY_MOBILE : ""}`}>
            <RotateCcw className="size-3.5" aria-hidden="true" /> <span className={canApprove ? "max-lg:sr-only" : ""}>Dựng lại</span>
          </button>
        )}
        {canRequc && (
          <button type="button" disabled={pending || requc.pending} onClick={() => requc.run("requc")}
            aria-label="Chấm QC lại" title="Chấm QC lại" className={`btn-secondary ${ACTION_BUTTON} ${canApprove ? ICON_ONLY_MOBILE : ""}`}>
            {requc.pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <ScanSearch className="size-3.5" aria-hidden="true" />} <span className={canApprove ? "max-lg:sr-only" : ""}>Chấm QC</span>
          </button>
        )}
        {canRepublish && (
          <button type="button" disabled={pending} onClick={() => publish(() => retryPublishAction(videoId))}
            className={`btn-primary ${ACTION_BUTTON}`}>
            <Send className="size-3.5" aria-hidden="true" /> Đăng lại
          </button>
        )}
        {pending && <Loader2 className="size-4 self-center animate-spin text-muted" aria-label="Đang xử lý" />}
      </div>
      {showsDiscard && <FootballDiscardConfirm pending={pending} onCancel={() => setReturning(false)} onConfirm={(note) => act(() => returnVideo(videoId, note, assetId))} />}
      {showsNoteForm && (
        <form className="flex gap-2" action={(form) => {
          const note = String(form.get("note") ?? "");
          act(() => returnVideo(videoId, note, assetId));
        }}>
          <input type="text" name="note" aria-label="Lý do trả lại" placeholder="Lý do trả lại" required autoFocus disabled={pending} />
          <button type="submit" className="btn-secondary shrink-0 !px-3 text-sm max-lg:!min-h-11" disabled={pending}>Gửi</button>
        </form>
      )}
      {result.ok && <p role="status" className="text-sm text-jade">{result.ok}</p>}
      {result.error && <p role="alert" className="text-sm text-danger">{result.error}</p>}
      <VideoToolResultNote result={requc.result} />
    </div>
  );
}

const TOOLS_IN_ACTION_BAR: readonly VideoToolId[] = ["requc", "rerender"];

/**
 * Khối "Công cụ khác" của panel: làm lại thumbnail/tiêu đề, chấm lại kịch bản; mỗi nút có xác nhận và một dòng nói rõ việc nó làm.
 * @param props - video, công cụ hợp lệ, công cụ đã có nút riêng nên ẩn khỏi khối
 * @returns khối công cụ, null khi không còn công cụ nào
 */
export function PanelTools({ videoId, tools, hiddenTools = TOOLS_IN_ACTION_BAR }: { videoId: number; tools: VideoToolId[]; hiddenTools?: readonly VideoToolId[] }) {
  const { run, pending, result } = useVideoTool(videoId);
  const extra = tools.filter((tool) => !hiddenTools.includes(tool));
  if (!extra.length) return null;
  return (
    <section aria-label="Công cụ khác" className="space-y-2">
      <h3 className="text-base font-bold lg:text-sm">Công cụ khác</h3>
      <ul className="grid grid-cols-2 gap-2">
        {extra.map((tool) => {
          const { label, icon: Icon, hint } = VIDEO_TOOL_COPY[tool];
          return (
            <li key={tool}>
              <button type="button" disabled={pending} title={hint} onClick={() => run(tool)}
                className="btn-secondary flex w-full items-center justify-center gap-1.5 !px-2.5 !py-1.5 text-sm max-lg:!min-h-12 max-lg:!text-base">
                <Icon className="size-4 shrink-0" aria-hidden="true" /> <span className="min-w-0">{label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <VideoToolResultNote result={result} />
    </section>
  );
}
