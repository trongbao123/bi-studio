import "./workflow.css";
import { Suspense } from "react";
import { parseStudioTaskId } from "@/lib/studio/task-state";
import { CrewWorkflow } from "../crew/crew-workflow";
import { StaffDirectory } from "./staff-directory";
import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { ActionForm } from "@/components/action-form";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { readWorkforceOverrides } from "@/lib/crew/overrides";
import { DEFAULT_PUBLISH_POLICY, normalizePublishPolicies, PUBLISH_POLICY_KEY } from "@/lib/crew/publish-policy";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { saveWorkflowSettings } from "./actions";

const CHANNELS = [
  { id: "lich-su", label: "Sử Ký Kể Chuyện", field: "historyPolicy" },
  { id: "chuyen-doi", label: "Chuyện Đời Lắng Đọng", field: "lifePolicy" },
] as const;

const THRESHOLD_FIELDS = [
  { key: "pass", label: "Đạt" },
  { key: "light", label: "Sửa nhẹ" },
  { key: "revise", label: "Sửa lại" },
] as const;

async function WorkflowGraph({ searchParams }: Pick<PageProps<"/studio/workflow">, "searchParams">) {
  const { video, q } = await searchParams;
  const videoId = parseStudioTaskId(video);
  if (video !== undefined && videoId === undefined) return <p role="status">Mã bản dựng không hợp lệ.</p>;
  return <CrewWorkflow videoId={videoId} pathname="/studio/workflow" search={typeof q === "string" ? q : undefined} />;
}

export default function WorkflowPage({ searchParams }: PageProps<"/studio/workflow">) {
  return <div className="space-y-4">
    <header><h1 className="text-xl font-semibold">Quy trình sản xuất</h1>
      <p className="text-sm text-muted">Sơ đồ chạy, ngưỡng QC và nhân sự AI.</p></header>
    <Suspense fallback={<p role="status">Đang tải sơ đồ chạy…</p>}><WorkflowGraph searchParams={searchParams} /></Suspense>
    <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải cấu hình nhân sự…</p>}>
      <WorkflowConfiguration searchParams={searchParams} />
    </Suspense>
  </div>;
}

async function WorkflowConfiguration({ searchParams }: Pick<PageProps<"/studio/workflow">, "searchParams">) {
  await connection();
  const [overrides, thresholds, settings, params] = await Promise.all([
    readWorkforceOverrides(),
    loadQcThresholds(true),
    db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, PUBLISH_POLICY_KEY)),
    searchParams,
  ]);
  const policies = normalizePublishPolicies(settings[0]?.value);

  return (
    <>
      <details className="workflow-settings">
        <summary>Quy trình · Kiểm duyệt và chính sách đăng</summary>
        <ActionForm action={saveWorkflowSettings} submitLabel="Lưu quy trình" className="space-y-4 p-4">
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
              const policy = policies[id] ?? DEFAULT_PUBLISH_POLICY;
              return (
                <label key={id} className="grid gap-1 text-sm">
                  {label}
                  <select name={field} aria-label={label} defaultValue={policy}>
                    <option value="auto">Tự động</option>
                    <option value="hybrid">Theo điểm QC</option>
                    <option value="approve">Chờ chủ kênh duyệt</option>
                  </select>
                </label>
              );
            })}
          </fieldset>
        </ActionForm>
      </details>
      <StaffDirectory videoId={parseStudioTaskId(params.video)} overrides={overrides} search={typeof params.q === "string" ? params.q : ""} />
    </>
  );
}
