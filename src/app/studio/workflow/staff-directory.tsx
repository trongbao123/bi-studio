import Form from "next/form";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { inspectorHref } from "@/components/crew/workforce-inspector-model";
import { crewRoutes, primaryRouteLabel, roleEnabled, type CrewOverrides } from "@/lib/crew/overrides";
import { DEPARTMENT_LABEL, ROSTER } from "@/lib/crew/roster";
import { PROVIDERS, type Route } from "@/lib/ai/routing";
import { setWorkflowRole } from "./actions";

type StaffDirectoryProps = { overrides: CrewOverrides; search: string; videoId?: number };

const ALL_CHANNELS = 2;

function fallbackLabel(route: Route): string {
  const provider = PROVIDERS.find(({ id }) => id === route.provider)?.label ?? route.provider;
  return route.model ? `${provider} · ${route.model}` : provider;
}

function searchKey(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d").trim();
}

/** Nhân sự AI dạng bảng cột theo phòng ban; mỗi vai một thẻ: model chính, số dự phòng, bật/tắt. */
export function StaffDirectory({ overrides, search, videoId }: StaffDirectoryProps) {
  const query = searchKey(search);
  const rows = ROSTER.map((role) => {
    const [first, ...fallbacks] = crewRoutes(role.id, overrides);
    const primary = first ? primaryRouteLabel(role.id, overrides) : "Công cụ chuyên dụng";
    const fallback = fallbacks.map(fallbackLabel).join(" → ");
    return { role, primary, fallback, fallbackCount: fallbacks.length, enabled: roleEnabled(role.id, overrides) };
  }).filter(({ role, primary, fallback }) =>
    [role.id, role.title, DEPARTMENT_LABEL[role.department], primary, fallback].some((value) => searchKey(value).includes(query))
  );
  const departments = Object.entries(DEPARTMENT_LABEL)
    .map(([department, label]) => ({ department, label, staff: rows.filter(({ role }) => role.department === department) }))
    .filter(({ staff }) => staff.length > 0);

  return <section aria-label="Danh sách nhân sự" className="space-y-3">
    <Form action="/studio/workflow" role="search" className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="tab" value="staff" />
      {videoId && <input type="hidden" name="video" value={videoId} />}
      <label htmlFor="staff-query" className="sr-only">Tìm nhân sự</label>
      <input id="staff-query" name="q" type="search" defaultValue={search} placeholder="Tìm vai trò, phòng ban hoặc model" className="min-h-12 min-w-0 flex-1 basis-60 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-base" />
      <button type="submit" className="btn-secondary min-h-12">Tìm</button>
      {search && <Link href={`/studio/workflow?tab=staff${videoId ? `&video=${videoId}` : ""}`} className="inline-flex min-h-11 items-center text-sm text-gold hover:underline">Xóa lọc</Link>}
      <span role="status" className="text-sm text-muted">{rows.length} / {ROSTER.length} vai trò</span>
    </Form>
    {!rows.length && <p className="glass rounded-2xl p-4 text-base text-muted">Không tìm thấy nhân sự phù hợp. Xoá từ khoá để xem lại toàn bộ.</p>}
    <div className="staff-board">
      {departments.map(({ department, label, staff }) => (
        <details key={department} open aria-label={label} className="staff-column">
          <summary><h2>{label}<span>{staff.length}</span></h2></summary>
          <ul>{staff.map(({ role, primary, fallback, fallbackCount, enabled }) => (
            <li key={role.id} className={enabled ? "" : "staff-off"}>
              <div className="flex items-start gap-2">
                <Link href={inspectorHref(new URLSearchParams(), { role: role.id, tab: "configuration" })} aria-label={`Cấu hình ${role.title}`} className="staff-role">{role.title}</Link>
                {role.channels.length < ALL_CHANNELS && <span className="staff-scope">{role.channels.map((id) => id === "lich-su" ? "Sử ký" : "Chuyện đời").join(", ")}</span>}
              </div>
              <p className="staff-model" title={fallback ? `Dự phòng: ${fallback}` : "Không có dự phòng"}>
                {primary}{fallbackCount > 0 && <span> +{fallbackCount}</span>}
              </p>
              {role.optional && <ActionForm action={setWorkflowRole} submitLabel={enabled ? "Tắt vai" : "Bật vai"} variant="secondary" className="staff-toggle">
                <input type="hidden" name="role" value={role.id} />
                <input type="hidden" name="enabled" value={String(!enabled)} />
              </ActionForm>}
            </li>
          ))}</ul>
        </details>
      ))}
    </div>
  </section>;
}
