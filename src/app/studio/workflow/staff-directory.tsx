import Form from "next/form";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { inspectorHref } from "@/components/crew/workforce-inspector-model";
import { crewRoutes, primaryRouteLabel, roleEnabled, type CrewOverrides } from "@/lib/crew/overrides";
import { DEPARTMENT_LABEL, ROSTER } from "@/lib/crew/roster";
import { PROVIDERS, type Route } from "@/lib/ai/routing";
import { setWorkflowRole } from "./actions";

type StaffDirectoryProps = { overrides: CrewOverrides; search: string; videoId?: number };

function fallbackLabel(route: Route): string {
  const provider = PROVIDERS.find(({ id }) => id === route.provider)?.label ?? route.provider;
  return route.model ? `${provider} · ${route.model}` : provider;
}

function searchKey(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d").trim();
}

export function StaffDirectory({ overrides, search, videoId }: StaffDirectoryProps) {
  const query = searchKey(search);
  const rows = ROSTER.map((role) => {
    const [first, ...fallbacks] = crewRoutes(role.id, overrides);
    const primary = first ? primaryRouteLabel(role.id, overrides) : "Công cụ chuyên dụng";
    const fallback = fallbacks.map(fallbackLabel).join(" → ");
    return { role, primary, fallback, enabled: roleEnabled(role.id, overrides) };
  }).filter(({ role, primary, fallback }) =>
    [role.id, role.title, DEPARTMENT_LABEL[role.department], primary, fallback].some((value) => searchKey(value).includes(query))
  );

  return <section aria-label="Danh sách nhân sự" className="staff-directory">
    <Form action="/studio/workflow" role="search" className="staff-search">
      {videoId && <input type="hidden" name="video" value={videoId} />}
      <label htmlFor="staff-query">Tìm nhân sự</label>
      <input id="staff-query" name="q" type="search" defaultValue={search} placeholder="Vai trò, phòng ban hoặc model" />
      <button type="submit" className="btn-secondary">Tìm</button>
      {search && <Link href={videoId ? `/studio/workflow?video=${videoId}` : "/studio/workflow"}>Xóa lọc</Link>}
      <span role="status">{rows.length} / {ROSTER.length} vai trò</span>
    </Form>
    {!rows.length && <p className="p-4">Không tìm thấy nhân sự phù hợp.</p>}
    {Object.entries(DEPARTMENT_LABEL).map(([department, label]) => {
      const staff = rows.filter(({ role }) => role.department === department);
      if (!staff.length) return null;
      return <section key={department} aria-label={label}>
        <h2>{label}<span>{staff.length}</span></h2>
        <ul>{staff.map(({ role, primary, fallback, enabled }) => <li key={role.id}>
          <Link href={inspectorHref(new URLSearchParams(), { role: role.id, tab: "configuration" })} aria-label={`Cấu hình ${role.title}`} className="staff-role">
            {role.title}<span aria-hidden="true">↗</span>
          </Link>
          <div><small>AI chính</small>{primary}</div>
          <div><small>Dự phòng</small>{fallback || "—"}</div>
          <div><small>Phạm vi</small>{role.channels.map((id) => id === "lich-su" ? "Sử Ký Kể Chuyện" : "Chuyện Đời Lắng Đọng").join(" · ")}</div>
          {role.optional ? <div><small>{enabled ? "Đang bật" : "Đang tắt"} · toàn studio</small>
            <ActionForm action={setWorkflowRole} submitLabel={enabled ? "Tắt vai" : "Bật vai"} variant="secondary">
              <input type="hidden" name="role" value={role.id} />
              <input type="hidden" name="enabled" value={String(!enabled)} />
            </ActionForm></div> : <div className="text-muted">Luôn bật</div>}
        </li>)}</ul>
      </section>;
    })}
  </section>;
}
