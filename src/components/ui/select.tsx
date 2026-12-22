"use client";

import { Check, ChevronsUpDown, Search } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SelectVariant } from "./enums/SelectVariant.enum";
import { filterOptions, groupOptions, moveActive, selectTriggerText, typeaheadMatch, type NavKey, type NavOption } from "@/lib/select-nav";

export type SelectOption = NavOption & {
  /** Icon nhỏ đứng đầu dòng (cả trong ô đóng lẫn danh sách). */
  icon?: ReactNode;
  /** Số hoặc nhãn nhỏ căn phải trong danh sách (vd số lượt gọi). */
  meta?: ReactNode;
};

export type SelectProps = {
  options: readonly SelectOption[];
  /** Có `value` = controlled; không có thì dùng `defaultValue`. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Có `name` thì sinh input ẩn để `<form>`/server action nhận giá trị như `<select name>`. */
  name?: string;
  id?: string;
  disabled?: boolean;
  placeholder?: string;
  /** Nhãn tiền tố trên nút: "Vai: Tất cả vai". */
  prefix?: string;
  "aria-label"?: string;
  /** Class thêm cho nút (ví dụ `!w-40`). */
  className?: string;
  size?: "sm" | "md";
  /** `ghost`: nút 40px viền mảnh, danh sách theo token bản sắc (--panel, --line-strong, --sel); mặc định `field`. */
  variant?: SelectVariant;
  /** Ô tìm kiếm: mặc định tự bật khi > 8 option. */
  searchable?: boolean;
  emptyText?: string;
};

const SEARCH_THRESHOLD = 8;
const POPOVER_MAX_HEIGHT = 340;
const POPOVER_MIN_WIDTH = 224;
const VIEWPORT_GAP = 12;
const TYPEAHEAD_RESET_MS = 700;
/** Nút kích hoạt kiểu ghost: cao 40px, viền --line-strong, nền --panel, bo theo token. */
const GHOST_TRIGGER = "h-10 rounded-[var(--r-card,2px)] border border-[var(--line-strong,#4d3641)] bg-[var(--panel,rgba(20,13,16,.8))] px-3 text-[15px] font-semibold text-[var(--fg,#f5ede6)] hover:bg-[var(--panel-2,rgba(30,20,25,.86))]";
/** Danh sách nổi kiểu ghost: nền --panel, viền --line-strong, bóng nhẹ. */
const GHOST_POPOVER = "rounded-[var(--r-card,2px)] border border-[var(--line-strong,#4d3641)] [background:linear-gradient(var(--panel,rgba(20,13,16,.8)),var(--panel,rgba(20,13,16,.8))),var(--bg,#0a0709)] text-[var(--fg,#f5ede6)] shadow-[0_12px_32px_rgba(0,0,0,.35)]";
/** Trạng thái hiển thị của một mục trong danh sách. */
type ItemState = {
  /** Danh sách kiểu ghost. */
  ghost: boolean;
  /** Mục bị khoá. */
  disabled: boolean;
  /** Con trỏ đang ở mục này. */
  hot: boolean;
  /** Mục đang được chọn. */
  on: boolean;
};

/** Lớp nền theo trạng thái cho kiểu ghost: chọn thắng hover. */
const GHOST_STATE_CLASS = { on: "bg-[color-mix(in_srgb,var(--accent,#f2c46d)_18%,transparent)]", hot: "bg-[var(--panel-2,rgba(30,20,25,.86))]" };

/** Lớp nền theo trạng thái cho kiểu field. */
const FIELD_STATE_CLASS = { on: "bg-accent/15", hot: "bg-white/[.07]", onHot: "!bg-accent/25" };

/**
 * Lớp CSS của một mục theo kiểu và trạng thái.
 * @param state - kiểu danh sách và trạng thái mục
 * @returns chuỗi lớp CSS
 */
function itemClass(state: ItemState): string {
  const shape = state.ghost ? GHOST_ITEM : "min-h-0 rounded-lg py-2";
  if (state.disabled) return `${shape} cursor-not-allowed opacity-40`;

  const palette = state.ghost ? GHOST_STATE_CLASS : FIELD_STATE_CLASS;
  const strongSelection = state.hot && !state.ghost ? FIELD_STATE_CLASS.onHot : "";
  if (state.on) return `${shape} ${palette.on} ${strongSelection}`;
  if (state.hot) return `${shape} ${palette.hot}`;

  return shape;
}

/** Mỗi mục kiểu ghost cao 40px. */
const GHOST_ITEM = "h-10 rounded-[var(--r-card,2px)] !text-[15px]";
const NAV_KEYS: readonly string[] = ["ArrowDown", "ArrowUp", "Home", "End"];

type Placement = { left: number; width: number; maxHeight: number; top?: number; bottom?: number };

/** Tính vị trí danh sách quanh nút: mở xuống, hết chỗ mà phía trên rộng hơn thì lật lên. */
function placeBelowOrAbove(rect: DOMRect): Placement {
  const width = Math.max(rect.width, POPOVER_MIN_WIDTH);
  const left = Math.min(Math.max(VIEWPORT_GAP, rect.left), Math.max(VIEWPORT_GAP, window.innerWidth - width - VIEWPORT_GAP));
  const below = window.innerHeight - rect.bottom - VIEWPORT_GAP - 6;
  const above = rect.top - VIEWPORT_GAP - 6;
  if (below < 220 && above > below) return { left, width, bottom: window.innerHeight - rect.top + 6, maxHeight: Math.min(POPOVER_MAX_HEIGHT, above) };
  return { left, width, top: rect.bottom + 6, maxHeight: Math.min(POPOVER_MAX_HEIGHT, below) };
}

function isPrintable(e: KeyboardEvent): boolean {
  return e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
}

/**
 * Ô chọn tuỳ biến thay `<select>` gốc: danh sách nổi (portal), nhóm, mô tả, icon, tìm kiếm, bàn phím đầy đủ.
 * Dùng được trong form (input ẩn theo `name`) và như component controlled/uncontrolled.
 */
export function Select({ // clean-scan-allow: component có sẵn ~190 dòng, task chỉ thêm prop `prefix`/`meta`; tách nhỏ là refactor ngoài phạm vi
  options,
  value,
  defaultValue,
  onChange,
  name,
  id,
  disabled,
  placeholder = "Chọn…",
  prefix,
  "aria-label": ariaLabel,
  className = "",
  size = "md",
  variant = SelectVariant.Field,
  searchable,
  emptyText = "Không có kết quả",
}: SelectProps) {
  const uid = useId();
  const listId = `${uid}-list`;
  const [inner, setInner] = useState(defaultValue ?? options[0]?.value ?? "");
  const current = value ?? inner;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<Placement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const showSearch = searchable ?? options.length > SEARCH_THRESHOLD;
  const visible = useMemo(() => filterOptions(options, query), [options, query]);
  // Danh sách phẳng theo đúng thứ tự hiển thị (sau khi gom nhóm) để chỉ số `active` khớp với bàn phím.
  const groups = useMemo(() => groupOptions(visible), [visible]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const selected = options.find((o) => o.value === current);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    setQuery("");
    if (refocus) triggerRef.current?.focus();
  }, []);

  const openList = () => {
    if (disabled) return;
    const at = flat.findIndex((o) => o.value === current && !o.disabled);
    setActive(at >= 0 ? at : moveActive(flat, -1, "Home"));
    setOpen(true);
  };

  const pick = (opt: SelectOption) => {
    if (opt.value === current) return;
    setInner(opt.value);
    onChange?.(opt.value);
  };

  const commit = (opt: SelectOption | undefined) => {
    if (opt && !opt.disabled) pick(opt);
    if (opt && !opt.disabled) close(true);
  };

  /** Gõ nhanh: gom ký tự trong ~0,7s rồi nhảy tới option khớp tiền tố. */
  const typeahead = (key: string, from: number, list: readonly SelectOption[]): number => {
    const now = Date.now();
    const buffer = now - typed.current.at > TYPEAHEAD_RESET_MS ? key : typed.current.text + key;
    typed.current = { text: buffer, at: now };
    return typeaheadMatch(list, buffer, from);
  };

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    setPlace(placeBelowOrAbove(triggerRef.current.getBoundingClientRect()));
  }, [open]);

  useEffect(() => {
    if (open && showSearch) searchRef.current?.focus({ preventScroll: true });
  }, [open, showSearch, place]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !triggerRef.current?.contains(t)) close(false);
    };
    // Cuộn ở ngoài danh sách (trang, bảng chi tiết) làm nút trôi đi → đóng; cuộn trong danh sách thì thôi.
    const onScroll = (e: Event) => {
      if (!popRef.current?.contains(e.target as Node)) close(false);
    };
    const onResize = () => close(false);
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open || active < 0) return;
    popRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, place]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (NAV_KEYS.includes(e.key) || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openList();
      } else if (isPrintable(e)) {
        const idx = typeahead(e.key, options.findIndex((o) => o.value === current), options);
        if (idx >= 0) pick(options[idx]);
      }
      return;
    }
    if (NAV_KEYS.includes(e.key)) {
      e.preventDefault();
      setActive((i) => moveActive(flat, i, e.key as NavKey));
    } else if (e.key === "Enter" || (e.key === " " && !showSearch)) {
      e.preventDefault();
      commit(flat[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "Tab") {
      close(false);
    } else if (!showSearch && isPrintable(e)) {
      const idx = typeahead(e.key, active, flat);
      if (idx >= 0) setActive(idx);
    }
  };

  const ghost = variant === SelectVariant.Ghost;
  const pad = size === "sm" ? "!py-1.5 text-xs" : "";
  const activeId = open && active >= 0 ? `${uid}-opt-${active}` : undefined;

  return (
    <>
      {name && <input type="hidden" name={name} value={current} />}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={showSearch ? undefined : activeId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onKeyDown}
        className={`${ghost ? GHOST_TRIGGER : "field hover:border-white/20"} flex min-w-0 items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60 ${open ? "!border-accent-2" : ""} ${pad} ${className}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected?.icon}
          <span className={`truncate ${selected ? "" : "text-muted"}`}>{selectTriggerText(prefix, selected?.label, placeholder)}</span>
        </span>
        <ChevronsUpDown size={14} className="shrink-0 text-muted" aria-hidden />
      </button>
      {open &&
        place &&
        createPortal(
          <div
            ref={popRef}
            style={{ position: "fixed", left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight }}
            className={`select-pop z-[100] flex flex-col overflow-hidden ${ghost ? GHOST_POPOVER : "rounded-xl border border-white/10 bg-surface-3 shadow-[0_18px_50px_rgba(0,0,0,.55),0_2px_8px_rgba(0,0,0,.35)]"}`}
          >
            {showSearch && (
              <div className="flex shrink-0 items-center gap-2 border-b border-white/[.06] px-3 py-2">
                <Search size={14} className="shrink-0 text-muted" aria-hidden />
                <input
                  ref={searchRef}
                  role="combobox"
                  aria-expanded
                  aria-controls={listId}
                  aria-activedescendant={activeId}
                  aria-label="Tìm trong danh sách"
                  value={query}
                  placeholder="Tìm…"
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActive(moveActive(groupOptions(filterOptions(options, e.target.value)).flatMap((g) => g.items), -1, "Home"));
                  }}
                  onKeyDown={onKeyDown}
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none focus-visible:!outline-none placeholder:text-muted"
                />
              </div>
            )}
            <div id={listId} role="listbox" aria-label={ariaLabel} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
              {flat.length === 0 && <p className="px-3 py-4 text-center text-xs text-muted">{emptyText}</p>}
              {groups.map((g, gi) => {
                // clean-scan-allow: nhánh render có sẵn, chỉ thêm ô `meta`
                const rows = g.items.map((o) => {
                  const idx = flat.indexOf(o);
                  const on = o.value === current;
                  const hot = idx === active;

                  return (
                    <div
                      key={o.value}
                      id={`${uid}-opt-${idx}`}
                      data-idx={idx}
                      role="option"
                      aria-selected={on}
                      aria-disabled={o.disabled || undefined}
                      onPointerMove={() => !o.disabled && active !== idx && setActive(idx)}
                      onClick={() => commit(o)}
                      className={`flex cursor-pointer items-center gap-2.5 px-2.5 text-sm transition-colors ${itemClass({ ghost, disabled: Boolean(o.disabled), hot, on })}`}
                    >
                      {o.icon && <span className="grid shrink-0 place-items-center">{o.icon}</span>}
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate ${on ? "font-semibold" : ""}`}>{o.label}</span>
                        {o.description && <span className="block truncate text-xs text-muted">{o.description}</span>}
                      </span>
                      {o.meta !== undefined && o.meta !== null && <span className="shrink-0 text-[13.5px] tabular-nums text-muted">{o.meta}</span>}
                      {on && <Check size={15} className="shrink-0 text-accent-2" aria-hidden />}
                    </div>
                  );
                });
                if (!g.label) return <div key={`g${gi}`}>{rows}</div>;
                return (
                  <div key={g.label} role="group" aria-label={g.label} className={gi > 0 ? "mt-1.5" : ""}>
                    <p className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted/80">{g.label}</p>
                    {rows}
                  </div>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
