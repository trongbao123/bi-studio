"use client";

import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ArrowUpRight, Clapperboard, Film, Maximize2, Megaphone, Minus, PenLine, Plus, Search, Server, Sparkles, Wand2, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { DEPARTMENT_LABEL, type CrewRole, type CrewRoleId } from "@/lib/crew/roster";
import type { CrewActivity } from "@/lib/crew/queries";

type Department = CrewRole["department"];

/** Trạng thái hiện tại của một vai — tính từ `workforceExecutionOverview` ở trang. */
export type OrgRoleState = {
  ai: string;
  running: { videoId: number | null; title: string | null } | null;
  queued: number;
  failed7d: number;
  issue: boolean;
  bottleneck: boolean;
};

/** Phần của một vai mà sơ đồ cần — gửi xuống client (không gửi cả `CrewRole`). */
export type OrgRole = Pick<CrewRole, "id" | "title" | "department" | "responsibilities">;

const DEPARTMENT_DUTY: Record<Department, string> = {
  management: "Điều phối cả đoàn, chốt lịch, báo cáo",
  development: "Tìm đề tài, viết và biên tập kịch bản",
  production: "Phân cảnh, nhân vật, vẽ ảnh, clip, giọng đọc",
  post: "Dựng phim, âm thanh, phụ đề, kiểm tra chất lượng",
  growth: "Tiêu đề, thumbnail, đăng kênh, đọc số liệu",
  engineering: "Máy dựng, GPU, hạ tầng",
};

/** Màu nhận diện + icon từng phòng (node phòng và avatar vai). */
const DEPARTMENT_TONE: Record<Department, { avatar: string; icon: LucideIcon }> = {
  management: { avatar: "bg-violet-500/20 text-violet-200 ring-violet-400/40", icon: Clapperboard },
  development: { avatar: "bg-sky-500/20 text-sky-200 ring-sky-400/40", icon: PenLine },
  production: { avatar: "bg-amber-500/20 text-amber-200 ring-amber-400/40", icon: Wand2 },
  post: { avatar: "bg-emerald-500/20 text-emerald-200 ring-emerald-400/40", icon: Film },
  growth: { avatar: "bg-pink-500/20 text-pink-200 ring-pink-400/40", icon: Megaphone },
  engineering: { avatar: "bg-zinc-500/20 text-zinc-200 ring-zinc-400/40", icon: Server },
};

type StatusKind = "running" | "issue" | "queued" | "idle";
type RoleStatus = { kind: StatusKind; label: string };
type StatusFilter = StatusKind | "all";

const STATUS_FILTERS: { kind: StatusFilter; label: string }[] = [
  { kind: "all", label: "Tất cả" },
  { kind: "running", label: "Đang làm" },
  { kind: "issue", label: "Kẹt" },
  { kind: "queued", label: "Chờ việc" },
];
const STATUS_TILE_LABEL: Record<StatusKind, string> = { running: "Đang làm", issue: "Kẹt", queued: "Chờ việc", idle: "Rảnh" };
const STATUS_STYLE: Record<StatusKind, { dot: string; text: string }> = {
  running: { dot: "bg-cyan-300 motion-safe:animate-pulse", text: "text-cyan-300" },
  issue: { dot: "bg-red-400", text: "text-red-300" },
  queued: { dot: "bg-amber-300", text: "text-amber-300" },
  idle: { dot: "bg-zinc-500", text: "text-muted" },
};

const ZOOM = { min: 0.5, max: 1.4, step: 0.1 };
/** Lề hai bên khi "Vừa màn hình" (px). */
const FIT_MARGIN_PX = 32;
/** Cổng vào/ra nằm ngang tầm header node (px tính từ mép trên node). */
const PORT_OFFSET_PX = 28;
/** Độ cong của đường nối: điểm điều khiển cách cổng bao nhiêu px. */
const CURVE_PULL_PX = 48;
/** Phòng có nhiều vai hơn ngưỡng này thì node chia 2 cột. */
const WIDE_NODE_ROLES = 7;
const NOT_AI = "Công cụ chuyên dụng";

/** Trạng thái hiển thị của một vai: đang làm › kẹt › chờ việc › rảnh. */
function roleStatus(state?: OrgRoleState): RoleStatus {
  if (state?.running) return { kind: "running", label: state.running.videoId ? `đang làm #${state.running.videoId}` : "đang làm" };
  if (state?.issue) return { kind: "issue", label: state.failed7d ? `kẹt · ${state.failed7d} lỗi/7 ngày` : "bị trả về" };
  if (state?.queued) return { kind: "queued", label: `${state.queued} việc chờ` };
  return { kind: "idle", label: "rảnh" };
}

const initials = (title: string) => title.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toUpperCase()).join("");

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;

function timeAgo(iso: string, now: number) {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / MS_PER_MINUTE));
  if (minutes < 1) return "vừa xong";
  if (minutes < MINUTES_PER_HOUR) return `${minutes} phút trước`;
  const hours = Math.round(minutes / MINUTES_PER_HOUR);
  return hours < HOURS_PER_DAY ? `${hours} giờ trước` : `${Math.round(hours / HOURS_PER_DAY)} ngày trước`;
}

type Point = { x: number; y: number };
type NodePorts = { in: Point; out: Point; top: Point; bottom: Point };
type PortSide = keyof NodePorts;
type Edge = { from: Department; fromSide: PortSide; to: Department; toSide: PortSide; live: boolean; dashed?: boolean };

/** Toạ độ góc trên-trái của `node` trong `root`, cộng dồn offset qua các tổ tiên có định vị (không bị `transform` làm lệch). */
function offsetWithin(node: HTMLElement, root: HTMLElement): Point {
  let x = 0, y = 0;
  for (let el: HTMLElement | null = node; el && el !== root; el = el.offsetParent as HTMLElement | null) {
    x += el.offsetLeft;
    y += el.offsetTop;
  }
  return { x, y };
}

/** Đo cổng nối của mọi `[data-node]` trong canvas bằng offset (không bị `scale` làm lệch), đo lại khi đổi kích thước. */
function useNodePorts(canvas: RefObject<HTMLDivElement | null>) {
  const [ports, setPorts] = useState<Partial<Record<Department, NodePorts>>>({});
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root) return;
    const measure = () => {
      const next: Partial<Record<Department, NodePorts>> = {};
      root.querySelectorAll<HTMLElement>("[data-node]").forEach((node) => {
        const { x, y } = offsetWithin(node, root);
        const w = node.offsetWidth;
        next[node.dataset.node as Department] = {
          in: { x, y: y + PORT_OFFSET_PX }, out: { x: x + w, y: y + PORT_OFFSET_PX },
          top: { x: x + w / 2, y }, bottom: { x: x + w / 2, y: y + node.offsetHeight },
        };
      });
      setPorts(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [canvas]);
  return ports;
}

/** Hướng kéo của điểm điều khiển Bézier theo cạnh cổng: ra phải, vào trái, lên trên, xuống dưới. */
const PULL: Record<PortSide, Point> = { out: { x: 1, y: 0 }, in: { x: -1, y: 0 }, top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 } };

function edgePath(edge: Edge, a: NodePorts, b: NodePorts): { d: string; start: Point; end: Point } {
  const start = a[edge.fromSide], end = b[edge.toSide];
  const c1 = { x: start.x + PULL[edge.fromSide].x * CURVE_PULL_PX, y: start.y + PULL[edge.fromSide].y * CURVE_PULL_PX };
  const c2 = { x: end.x + PULL[edge.toSide].x * CURVE_PULL_PX, y: end.y + PULL[edge.toSide].y * CURVE_PULL_PX };
  return { start, end, d: `M${start.x},${start.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${end.x},${end.y}` };
}

/** Đường cong nối các node; đường "live" (phòng nguồn có vai đang làm) sáng cyan + chạy nét đứt. */
function FlowEdges({ edges, ports }: { edges: Edge[]; ports: Partial<Record<Department, NodePorts>> }) {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full overflow-visible">
      {edges.map((edge) => {
        const a = ports[edge.from], b = ports[edge.to];
        if (!a || !b) return null;
        const { d, start, end } = edgePath(edge, a, b);
        return (
          <g key={`${edge.from}-${edge.to}`}>
            <path d={d} fill="none" stroke={edge.live ? "rgba(34,211,238,.22)" : "rgba(255,255,255,.18)"} strokeWidth={edge.live ? 6 : 1.5} strokeDasharray={edge.dashed ? "4 5" : undefined} />
            {edge.live && <path d={d} fill="none" stroke="#67e8f9" strokeWidth={1.75} strokeDasharray="6 6" className="motion-safe:[animation:crew-flow_1s_linear_infinite]" />}
            {[start, end].map((p) => <circle key={`${p.x}-${p.y}`} cx={p.x} cy={p.y} r={4} fill="#0a0c11" stroke="rgba(255,255,255,.5)" strokeWidth={1.5} />)}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Sơ đồ luồng đoàn phim AI: Giám đốc sản xuất → 4 phòng nối bằng đường cong theo thứ tự giao việc, Hạ tầng đỡ
 * phía dưới. Tìm/lọc làm mờ vai không khớp, zoom + vừa màn hình, bấm vai → tab Chi tiết; tab Nhật ký là các lượt
 * chạy mới nhất; 4 thẻ dưới đếm vai theo trạng thái (bấm để lọc).
 */
export function OrgChart({ roles, states, activity }: { roles: OrgRole[]; states: Record<string, OrgRoleState>; activity: CrewActivity[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [selected, setSelected] = useState<CrewRoleId | null>(null);
  const [tab, setTab] = useState<"detail" | "log">("log");

  const status = useMemo(() => new Map(roles.map((role) => [role.id, roleStatus(states[role.id])])), [roles, states]);
  const counts = useMemo(() => {
    const tally: Record<StatusKind, number> = { running: 0, issue: 0, queued: 0, idle: 0 };
    for (const s of status.values()) tally[s.kind]++;
    return tally;
  }, [status]);
  const needle = query.trim().toLowerCase();
  const matches = (role: OrgRole) =>
    (filter === "all" || status.get(role.id)?.kind === filter) &&
    (!needle || `${role.title} ${role.responsibilities.join(" ")} ${states[role.id]?.ai ?? ""}`.toLowerCase().includes(needle));

  const pick = (id: CrewRoleId) => { setSelected(id); setTab("detail"); };
  const picked = selected ? roles.find((role) => role.id === selected) : undefined;
  const titleOf = new Map(roles.map((role) => [role.id, role.title]));

  return (
    <div className="space-y-3">
      <style>{"@keyframes crew-flow{to{stroke-dashoffset:-24}}"}</style>
      <MobileRoster roles={roles} states={states} status={status} matches={matches} counts={counts} query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} />
      <div className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0a0c11]/95 max-lg:hidden lg:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Toolbar query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} counts={counts} />
          <FlowCanvas roles={roles} states={states} status={status} matches={matches} selected={selected} onPick={pick} />
        </div>
        <aside className="flex min-h-0 w-full shrink-0 flex-col border-t border-white/10 bg-white/[.02] lg:w-80 lg:border-l lg:border-t-0">
          <div role="tablist" className="flex gap-4 border-b border-white/10 px-4">
            {([["detail", "Chi tiết"], ["log", "Nhật ký"]] as const).map(([id, label]) => (
              <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
                className={`-mb-px border-b-2 py-3 text-sm ${tab === id ? "border-sky-400 text-white" : "border-transparent text-muted hover:text-white"}`}>{label}</button>
            ))}
          </div>
          {tab === "log" && <ActivityLog activity={activity} titleOf={titleOf} onPick={pick} />}
          {tab === "detail" && picked && <RoleDetail role={picked} state={states[picked.id]} status={status.get(picked.id)!} onClose={() => { setSelected(null); setTab("log"); }} />}
          {tab === "detail" && !picked && <p className="p-5 text-sm text-muted">Bấm một vai trên sơ đồ để xem AI đang giao, việc đang làm và trách nhiệm.</p>}
        </aside>
      </div>
      <div className="max-lg:hidden"><StatusTiles counts={counts} total={roles.length} filter={filter} onFilter={setFilter} /></div>
    </div>
  );
}

const STATUS_CHIP: Record<StatusKind, { tone: string; label: string }> = {
  running: { tone: "chip-run", label: "Đang làm" },
  issue: { tone: "chip-bad", label: "Kẹt" },
  queued: { tone: "chip-warn", label: "Chờ việc" },
  idle: { tone: "chip-idle", label: "Rảnh" },
};

type MobileRosterProps = Omit<CanvasProps, "selected" | "onPick"> & {
  counts: Record<StatusKind, number>; query: string; onQuery: (q: string) => void; filter: StatusFilter; onFilter: (f: StatusFilter) => void;
};

/** Điện thoại: thay sơ đồ kéo-thả bằng danh sách phòng; mỗi vai là một dòng chạm được dẫn tới hồ sơ vai. */
function MobileRoster({ roles, states, status, matches, counts, query, onQuery, filter, onFilter }: MobileRosterProps) {
  const departments = (Object.keys(DEPARTMENT_LABEL) as Department[])
    .map((department) => ({ department, staff: roles.filter((role) => role.department === department && matches(role)) }))
    .filter(({ staff }) => staff.length > 0);
  return (
    <div className="space-y-4 lg:hidden">
      <StatusTiles counts={counts} total={roles.length} filter={filter} onFilter={onFilter} />
      <div className="glass overflow-hidden rounded-2xl"><Toolbar query={query} onQuery={onQuery} filter={filter} onFilter={onFilter} counts={counts} /></div>
      {departments.length === 0 && <p className="glass rounded-2xl p-4 text-base text-muted">Không có vai nào khớp. Xoá bộ lọc hoặc đổi từ khoá tìm.</p>}
      {departments.map(({ department, staff }) => {
        const tone = DEPARTMENT_TONE[department];
        const Icon = tone.icon;
        return (
          <details key={department} open className="glass overflow-hidden rounded-2xl">
            <summary className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2">
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl ring-1 ${tone.avatar}`}><Icon aria-hidden="true" className="size-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xl font-bold">{DEPARTMENT_LABEL[department]}</span>
                <span className="block truncate text-sm text-muted">{DEPARTMENT_DUTY[department]}</span>
              </span>
              <span className="shrink-0 text-base tabular-nums text-muted">{staff.length}</span>
            </summary>
            <ul className="divide-y divide-white/[.06] border-t border-white/[.06]">
              {staff.map((role) => {
                const roleState = status.get(role.id)!;
                const chip = STATUS_CHIP[roleState.kind];
                return (
                  <li key={role.id}>
                    <Link href={`/studio/crew/${role.id}`} className="flex min-h-14 items-center gap-3 px-4 py-2">
                      <span className={`grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold ring-1 ${tone.avatar}`}>{initials(role.title)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base font-medium">{role.title}</span>
                        <span className="block truncate text-sm text-muted">{roleState.kind === "idle" ? states[role.id]?.ai ?? "—" : roleState.label}</span>
                      </span>
                      <span className={`chip ${chip.tone} !text-sm`}>{chip.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </div>
  );
}

function Toolbar({ query, onQuery, filter, onFilter, counts }: {
  query: string; onQuery: (q: string) => void; filter: StatusFilter; onFilter: (f: StatusFilter) => void; counts: Record<StatusKind, number>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-3">
      <label className="flex h-11 min-w-52 flex-1 items-center gap-2 rounded-lg border border-white/10 bg-white/[.04] px-3 text-base focus-within:border-white/25 sm:flex-none">
        <Search aria-hidden="true" className="size-4 text-muted" />
        <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Tìm vai, việc, AI…" className="w-full bg-transparent outline-none placeholder:text-muted" />
      </label>
      <div role="group" aria-label="Lọc theo trạng thái" className="flex flex-wrap gap-1">
        {STATUS_FILTERS.map(({ kind, label }) => (
          <button key={kind} type="button" onClick={() => onFilter(kind)} aria-pressed={filter === kind}
            className={`h-11 rounded-lg px-3 text-sm transition-colors ${filter === kind ? "bg-white/15 text-white" : "text-muted hover:bg-white/[.06]"}`}>
            {label}{kind !== "all" && <span className="ml-1.5 tabular-nums opacity-70">{counts[kind]}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

type CanvasProps = {
  roles: OrgRole[]; states: Record<string, OrgRoleState>; status: Map<CrewRoleId, RoleStatus>;
  matches: (role: OrgRole) => boolean; selected: CrewRoleId | null; onPick: (id: CrewRoleId) => void;
};

/** Canvas lưới chấm: các node phòng + đường nối + điều khiển zoom ghim góc dưới trái. */
function FlowCanvas(props: CanvasProps) {
  const [zoom, setZoom] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const ports = useNodePorts(canvas);
  const inDepartment = (department: Department) => props.roles.filter((role) => role.department === department);
  const busy = (department: Department) => inDepartment(department).some((role) => props.status.get(role.id)?.kind === "running");
  const hasSupport = inDepartment("engineering").length > 0;
  // Hàng trên: Quản lý → Phát triển → Sản xuất; vòng xuống hàng dưới: Hậu kỳ → Tăng trưởng (chảy ngược sang trái).
  const edges: Edge[] = [
    { from: "management", fromSide: "out", to: "development", toSide: "in", live: busy("management") || busy("development") },
    { from: "development", fromSide: "out", to: "production", toSide: "in", live: busy("development") },
    { from: "production", fromSide: "bottom", to: "post", toSide: "top", live: busy("production") },
    { from: "post", fromSide: "in", to: "growth", toSide: "out", live: busy("post") },
    ...(hasSupport ? [{ from: "engineering", fromSide: "top", to: "post", toSide: "bottom", live: busy("engineering"), dashed: true } as const] : []),
  ];
  const clampZoom = (value: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(value / ZOOM.step) * ZOOM.step));
  const fitToScreen = () => {
    if (!viewport.current || !canvas.current) return;
    setZoom(clampZoom(Math.min(1, (viewport.current.clientWidth - FIT_MARGIN_PX) / canvas.current.scrollWidth)));
  };
  // `scale` không đổi kích thước chiếm chỗ → tự đặt khung bọc bằng kích thước canvas × zoom, khỏi khoảng trống thừa.
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root) return;
    const measure = () => setSize({ w: root.scrollWidth, h: root.scrollHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  // Mở trang: sơ đồ rộng hơn khung (màn ≤1440px) thì tự thu vừa, không để phòng bên phải bị cắt.
  useLayoutEffect(() => {
    if (!viewport.current || !canvas.current) return;
    const ratio = (viewport.current.clientWidth - FIT_MARGIN_PX) / canvas.current.scrollWidth;
    if (ratio < 1) setZoom(Math.max(ZOOM.min, Math.floor(ratio / ZOOM.step) * ZOOM.step));
  }, []);
  const node = (department: Department) => <DepartmentNode {...props} department={department} roles={inDepartment(department)} live={busy(department)} />;

  return (
    <div className="relative flex-1">
    <div ref={viewport} className="h-full overflow-x-auto bg-[radial-gradient(rgba(255,255,255,.07)_1px,transparent_1px)] [background-size:22px_22px]">
      <div style={size ? { width: size.w * zoom, height: size.h * zoom } : undefined}>
      <div className="origin-top-left transition-transform duration-200" style={{ transform: `scale(${zoom})` }}>
        <div ref={canvas} className="relative w-max px-10 pb-10 pt-16">
          <FlowEdges edges={edges} ports={ports} />
          <div className="relative grid grid-cols-[270px_270px_270px] items-start gap-x-20 gap-y-24">
            <div className="pt-16">{node("management")}</div>
            {node("development")}
            {node("production")}
            {node("growth")}
            <div className="col-span-2">{node("post")}</div>
            {hasSupport && <div className="col-span-2 col-start-2 flex justify-center">{node("engineering")}</div>}
          </div>
        </div>
      </div>
      </div>
    </div>
      <div className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#12151c]/95 p-0.5 shadow-lg">
        <button type="button" aria-label="Thu nhỏ" onClick={() => setZoom(clampZoom(zoom - ZOOM.step))} className="grid size-8 place-items-center rounded-md hover:bg-white/10"><Minus className="size-4" /></button>
        <span className="w-11 text-center text-xs tabular-nums text-muted">{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Phóng to" onClick={() => setZoom(clampZoom(zoom + ZOOM.step))} className="grid size-8 place-items-center rounded-md hover:bg-white/10"><Plus className="size-4" /></button>
        <button type="button" onClick={fitToScreen} className="flex h-8 items-center gap-1.5 rounded-md px-2 text-xs hover:bg-white/10"><Maximize2 className="size-3.5" />Vừa màn hình</button>
      </div>
    </div>
  );
}

function DepartmentNode({ department, roles, states, status, matches, selected, onPick, live }: Omit<CanvasProps, "roles"> & {
  department: Department; roles: OrgRole[]; live: boolean;
}) {
  const tone = DEPARTMENT_TONE[department];
  const Icon = tone.icon;
  const wide = roles.length > WIDE_NODE_ROLES;
  return (
    <section data-node={department} aria-label={DEPARTMENT_LABEL[department]}
      className={`relative rounded-2xl border bg-[#10131a] shadow-[0_20px_50px_-20px_rgba(0,0,0,.8)] ${live ? "border-cyan-400/40" : "border-white/10"} ${wide ? "w-full" : "w-[270px]"}`}>
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <span className={`grid size-9 place-items-center rounded-xl ring-1 ${tone.avatar}`}><Icon aria-hidden="true" className="size-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{DEPARTMENT_LABEL[department]}</span>
          <span className="block truncate text-xs text-muted">{DEPARTMENT_DUTY[department]}</span>
        </span>
        <span className="shrink-0 rounded-md bg-white/[.06] px-1.5 py-0.5 text-xs tabular-nums text-muted">{roles.length}</span>
      </header>
      <ul className={`grid gap-1 p-2 ${wide ? "grid-cols-[repeat(2,minmax(0,1fr))]" : "grid-cols-[minmax(0,1fr)]"}`}>
        {roles.map((role) => (
          <li key={role.id} className="min-w-0">
            <RoleRow role={role} ai={states[role.id]?.ai} status={status.get(role.id)!} tone={tone.avatar}
              dimmed={!matches(role)} active={selected === role.id} onPick={() => onPick(role.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function RoleRow({ role, ai, status, tone, dimmed, active, onPick }: {
  role: OrgRole; ai?: string; status: RoleStatus; tone: string; dimmed: boolean; active: boolean; onPick: () => void;
}) {
  const style = STATUS_STYLE[status.kind];
  return (
    <button type="button" onClick={onPick} aria-pressed={active}
      className={`flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition duration-150 hover:bg-white/[.06] ${active ? "bg-white/10 ring-1 ring-white/30" : ""} ${dimmed ? "opacity-25" : ""}`}>
      <span className={`relative grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold ring-1 ${tone}`}>
        {initials(role.title)}
        <span aria-hidden="true" className={`absolute -bottom-0.5 -right-0.5 size-2 rounded-full ring-2 ring-[#10131a] ${style.dot}`} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] text-zinc-100">{role.title}</span>
        <span className="flex items-center gap-1 truncate text-xs text-muted">
          {ai && ai !== NOT_AI && <Sparkles aria-hidden="true" className="size-2.5 shrink-0" />}
          <span className="truncate">{ai ?? "—"}</span>
        </span>
      </span>
      {status.kind !== "idle" && <span className={`max-w-[45%] shrink-0 truncate rounded-full bg-white/[.04] px-1.5 py-0.5 text-xs ${style.text}`}>{status.label}</span>}
    </button>
  );
}

function StatusTiles({ counts, total, filter, onFilter }: { counts: Record<StatusKind, number>; total: number; filter: StatusFilter; onFilter: (f: StatusFilter) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {(["running", "issue", "queued", "idle"] as const).map((kind) => (
        <button key={kind} type="button" onClick={() => onFilter(filter === kind ? "all" : kind)} aria-pressed={filter === kind}
          className={`rounded-xl border bg-white/[.03] p-4 text-left transition-colors hover:bg-white/[.06] ${filter === kind ? "border-white/40" : "border-white/10"}`}>
          <p className="flex items-center gap-2 text-sm text-muted"><span className={`size-2 rounded-full ${STATUS_STYLE[kind].dot}`} />{STATUS_TILE_LABEL[kind]}</p>
          <p className={`mt-1 text-2xl font-semibold tabular-nums ${STATUS_STYLE[kind].text}`}>{counts[kind]}<span className="ml-1 text-sm font-normal text-muted">/ {total}</span></p>
        </button>
      ))}
    </div>
  );
}

function RoleDetail({ role, state, status, onClose }: { role: OrgRole; state?: OrgRoleState; status: RoleStatus; onClose: () => void }) {
  const tone = DEPARTMENT_TONE[role.department];
  const style = STATUS_STYLE[status.kind];
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex justify-end p-2"><button type="button" aria-label="Đóng" onClick={onClose} className="grid size-8 place-items-center rounded-md text-muted hover:bg-white/10"><X className="size-4" /></button></div>
      <div className="flex flex-col items-center px-5 pb-5 text-center">
        <span className={`grid size-16 place-items-center rounded-full text-lg font-semibold ring-2 ${tone.avatar}`}>{initials(role.title)}</span>
        <h2 className="mt-3 text-lg font-semibold">{role.title}</h2>
        <p className="text-xs text-muted">{DEPARTMENT_LABEL[role.department]}</p>
        <p className={`mt-2 flex items-center gap-1.5 text-xs ${style.text}`}><span className={`size-2 rounded-full ${style.dot}`} />{status.label}</p>
        <Link href={`/studio/crew/${role.id}`} className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-zinc-200">
          Hồ sơ & lượt chạy <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
      <dl className="space-y-3 border-t border-white/10 px-5 py-4 text-sm">
        <div><dt className="text-xs text-muted">AI đang giao</dt><dd className="mt-0.5">{state?.ai ?? "—"}</dd></div>
        {state?.running?.title && <div><dt className="text-xs text-muted">Đang làm</dt><dd className="mt-0.5">#{state.running.videoId} · {state.running.title}</dd></div>}
        <div><dt className="text-xs text-muted">Lỗi 7 ngày</dt><dd className="mt-0.5 tabular-nums">{state?.failed7d ?? 0}</dd></div>
        <div>
          <dt className="text-xs text-muted">Trách nhiệm</dt>
          <dd><ul className="mt-1 list-disc space-y-1 pl-4 text-zinc-300">{role.responsibilities.map((line) => <li key={line}>{line}</li>)}</ul></dd>
        </div>
      </dl>
    </div>
  );
}

const ACTIVITY_LABEL: Record<CrewActivity["status"], { label: string; tone: string }> = {
  running: { label: "đang chạy", tone: "bg-cyan-400/15 text-cyan-300" },
  done: { label: "xong", tone: "bg-emerald-400/15 text-emerald-300" },
  returned: { label: "trả về", tone: "bg-amber-400/15 text-amber-300" },
  failed: { label: "lỗi", tone: "bg-red-400/15 text-red-300" },
  skipped: { label: "bỏ qua", tone: "bg-zinc-500/20 text-zinc-300" },
  queued: { label: "chờ", tone: "bg-zinc-500/20 text-zinc-300" },
};

function ActivityLog({ activity, titleOf, onPick }: { activity: CrewActivity[]; titleOf: Map<CrewRoleId, string>; onPick: (role: CrewRoleId) => void }) {
  const [now] = useState(() => Date.now());
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center justify-between px-4 py-3">
        <h2 className="text-sm font-semibold">Lượt chạy mới nhất</h2>
        <span className="flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-2 py-0.5 text-xs text-emerald-300"><span className="size-1.5 rounded-full bg-emerald-300 motion-safe:animate-pulse" />Trực tiếp</span>
      </header>
      {activity.length === 0 && <p className="px-4 text-sm text-muted">Chưa có lượt chạy nào.</p>}
      <ol className="flex-1 space-y-2 overflow-y-auto px-3 pb-3">
        {activity.map((item) => {
          const badge = ACTIVITY_LABEL[item.status];
          return (
            <li key={item.id} className="rounded-xl border border-white/10 bg-white/[.03] p-3 transition-colors hover:bg-white/[.06]">
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => onPick(item.role)} className="truncate text-left text-sm font-medium hover:underline">{titleOf.get(item.role) ?? item.role}</button>
                <span className="shrink-0 text-xs text-muted">{timeAgo(item.at, now)}</span>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-zinc-400">{item.summary ?? "—"}</p>
              <div className="mt-2 flex items-center gap-2 text-xs">
                <span className={`rounded-full px-2 py-0.5 ${badge.tone}`}>{badge.label}</span>
                {item.videoId && <Link href={`/videos/${item.videoId}`} className="text-muted hover:text-white">video #{item.videoId}</Link>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
