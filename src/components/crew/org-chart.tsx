import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import { DEPARTMENT_LABEL, ROSTER, type CrewRole, type CrewRoleId } from "@/lib/crew/roster";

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

/** Thứ tự giao việc giữa các phòng: truyện → hình/giọng → dựng/QC → đăng/tăng trưởng. */
const FLOW: Department[] = ["development", "production", "post", "growth"];

/** Phòng ban chịu trách nhiệm gì — một dòng, để nhìn sơ đồ là hiểu ai lo khâu nào. */
const DEPARTMENT_DUTY: Record<Department, string> = {
  management: "Điều phối cả đoàn, chốt lịch, báo cáo",
  development: "Tìm đề tài, viết và biên tập kịch bản",
  production: "Phân cảnh, nhân vật, vẽ ảnh, clip, giọng đọc",
  post: "Dựng phim, âm thanh, phụ đề, kiểm tra chất lượng",
  growth: "Tiêu đề, thumbnail, đăng kênh, đọc số liệu",
  engineering: "Máy dựng, GPU, hạ tầng",
};

const DEPARTMENT_ACCENT: Record<Department, string> = {
  management: "border-violet-400/40",
  development: "border-sky-400/40",
  production: "border-amber-400/40",
  post: "border-emerald-400/40",
  growth: "border-pink-400/40",
  engineering: "border-zinc-400/30",
};

const byDepartment = (department: Department) => ROSTER.filter((role) => role.department === department);

/**
 * Sơ đồ tổ chức đoàn phim AI: Giám đốc sản xuất ở trên, các phòng nối theo thứ tự giao việc, mỗi vai ghi
 * trách nhiệm chính + AI đang giao + đang làm/kẹt/rảnh. Bấm vai → hồ sơ + lượt chạy của vai đó.
 */
export function OrgChart({ states }: { states: Map<CrewRoleId, OrgRoleState> }) {
  const [lead] = byDepartment("management");
  const support = byDepartment("engineering");
  return (
    <div className="space-y-3">
      {lead && (
        <div className="flex flex-col items-center">
          <div className="w-full max-w-sm"><RoleNode role={lead} state={states.get(lead.id)} department="management" /></div>
          <ChevronDown aria-hidden="true" className="mt-1 size-4 text-muted" />
        </div>
      )}
      <ol className="grid gap-3 lg:grid-cols-[repeat(4,minmax(0,1fr))]" aria-label="Các phòng theo thứ tự giao việc">
        {FLOW.map((department, index) => (
          <li key={department} className="relative min-w-0">
            {index > 0 && <ArrowRight aria-hidden="true" className="absolute -left-3 top-5 hidden size-4 -translate-x-1/2 text-muted lg:block" />}
            <DepartmentColumn department={department} states={states} />
          </li>
        ))}
      </ol>
      {support.length > 0 && (
        <section aria-label={DEPARTMENT_LABEL.engineering} className={`rounded-xl border border-dashed ${DEPARTMENT_ACCENT.engineering} bg-black/20 p-3`}>
          <DepartmentHeading department="engineering" count={support.length} />
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {support.map((role) => <RoleNode key={role.id} role={role} state={states.get(role.id)} department="engineering" />)}
          </div>
        </section>
      )}
    </div>
  );
}

function DepartmentColumn({ department, states }: { department: Department; states: Map<CrewRoleId, OrgRoleState> }) {
  const roles = byDepartment(department);
  return (
    <section aria-label={DEPARTMENT_LABEL[department]} className={`h-full rounded-xl border-t-2 ${DEPARTMENT_ACCENT[department]} border-x border-b border-x-white/10 border-b-white/10 bg-black/25 p-3`}>
      <DepartmentHeading department={department} count={roles.length} />
      <div className="mt-2 space-y-2">
        {roles.map((role) => <RoleNode key={role.id} role={role} state={states.get(role.id)} department={department} />)}
      </div>
    </section>
  );
}

function DepartmentHeading({ department, count }: { department: Department; count: number }) {
  return (
    <header>
      <h2 className="flex items-baseline justify-between gap-2 text-sm font-semibold">
        {DEPARTMENT_LABEL[department]} <span className="text-xs font-normal text-muted">{count} vai</span>
      </h2>
      <p className="text-xs text-muted">{DEPARTMENT_DUTY[department]}</p>
    </header>
  );
}

function RoleNode({ role, state, department }: { role: CrewRole; state?: OrgRoleState; department: Department }) {
  const status = roleStatus(state);
  return (
    <Link href={`/studio/crew?view=roles&role=${role.id}`}
      className={`block rounded-lg border bg-white/[.03] px-3 py-2 transition-colors hover:bg-white/[.07] ${status.border}`}
      title={role.responsibilities.join(" · ")} data-department={department}>
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${status.dot}`} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{role.title}</span>
        <span className={`shrink-0 text-[11px] ${status.text}`}>{status.label}</span>
      </div>
      <p className="mt-0.5 line-clamp-2 text-xs text-zinc-400">{role.responsibilities[0]}</p>
      {state?.ai && <p className="mt-1 truncate text-[11px] text-muted">AI: {state.ai}</p>}
    </Link>
  );
}

/** Đang làm (cyan) · kẹt (đỏ) · chờ việc (vàng) · rảnh (xám) — mỗi vai một trạng thái dễ đọc. */
function roleStatus(state?: OrgRoleState) {
  if (state?.running) return { label: state.running.videoId ? `đang làm #${state.running.videoId}` : "đang làm", dot: "bg-cyan-300 motion-safe:animate-pulse", text: "text-cyan-300", border: "border-cyan-400/30" };
  if (state?.issue) return { label: state.failed7d ? `kẹt · ${state.failed7d} lỗi/7 ngày` : "bị trả về", dot: "bg-red-400", text: "text-red-300", border: "border-red-400/30" };
  if (state?.queued) return { label: `${state.queued} việc chờ`, dot: "bg-amber-300", text: "text-amber-300", border: "border-white/10" };
  return { label: "rảnh", dot: "bg-zinc-500", text: "text-muted", border: "border-white/10" };
}
