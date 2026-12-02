import Link from "next/link";
import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { ActionForm } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { loadCrewOverrides, roleEnabled } from "@/lib/crew/overrides";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { ROSTER } from "@/lib/crew/roster";
import { saveWorkflowSettings, setWorkflowRole } from "./actions";

const CHANNELS = [
  { id: "lich-su", label: "Sử Ký Kể Chuyện", field: "historyPolicy" },
  { id: "chuyen-doi", label: "Chuyện Đời Lắng Đọng", field: "lifePolicy" },
] as const;

const THRESHOLD_FIELDS = [
  { key: "pass", label: "Đạt" },
  { key: "light", label: "Sửa nhẹ" },
  { key: "revise", label: "Sửa lại" },
] as const;

export default async function WorkflowPage() {
  await connection();
  const [overrides, thresholds, settings] = await Promise.all([
    loadCrewOverrides(),
    loadQcThresholds(true),
    db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, "publish_policy")),
  ]);
  const policies = settings[0]?.value as Partial<Record<(typeof CHANNELS)[number]["id"], unknown>> | undefined;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Đoàn phim" title="Quy trình" />
      <ActionForm action={saveWorkflowSettings} submitLabel="Lưu quy trình" className="glass space-y-4 rounded-xl p-4">
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-2 font-medium">Ngưỡng QC</legend>
          {THRESHOLD_FIELDS.map(({ key, label }) => (
            <label key={key} className="grid gap-1 text-sm">
              {label}
              <input required name={key} type="number" min="0" max="100" step="any" defaultValue={thresholds[key]} />
            </label>
          ))}
        </fieldset>
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-2 font-medium">Chính sách đăng</legend>
          {CHANNELS.map(({ id, label, field }) => {
            const policy = policies?.[id];
            return (
              <label key={id} className="grid gap-1 text-sm">
                {label}
                <select name={field} defaultValue={policy === "auto" || policy === "approve" ? policy : "hybrid"}>
                  <option value="auto">Tự động</option>
                  <option value="hybrid">Theo điểm QC</option>
                  <option value="approve">Chờ chủ kênh duyệt</option>
                </select>
              </label>
            );
          })}
        </fieldset>
      </ActionForm>
      {CHANNELS.map(({ id, label }) => (
        <section key={id} className="space-y-2">
          <h2 className="font-semibold">{label}</h2>
          <ol className="flex flex-wrap gap-2">
            {ROSTER.filter(({ channels }) => channels.includes(id)).map((role) => (
              <li key={role.id} className="glass rounded-lg px-3 py-2 text-sm">
                <Link href={`/studio/crew/${role.id}`}>{role.title}</Link>
                {role.optional && (
                  <ActionForm action={setWorkflowRole} submitLabel={roleEnabled(role.id, overrides) ? "Tắt" : "Bật"} variant="secondary" className="mt-2">
                    <input type="hidden" name="role" value={role.id} />
                    <input type="hidden" name="enabled" value={String(!roleEnabled(role.id, overrides))} />
                  </ActionForm>
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
