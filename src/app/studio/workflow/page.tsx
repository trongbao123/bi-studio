import "./workflow.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { parseStudioTaskId } from "@/lib/studio/task-state";
import { StaffDirectory } from "./staff-directory";
import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { ActionForm } from "@/components/action-form";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { loadJobOverrides } from "@/lib/ai/job-routing";
import { readWorkforceOverrides } from "@/lib/crew/overrides";
import { DEFAULT_PUBLISH_POLICY, normalizePublishPolicies, PUBLISH_POLICY_KEY } from "@/lib/crew/publish-policy";
import { loadQcThresholds } from "@/lib/crew/qc-score";
import { PageHeader } from "@/components/ui/page-header";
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

// Sơ đồ chạy của từng video nằm ở /videos/[id] (cùng FlowStudio) — trang này chỉ còn phần cấu hình.
const TABS = [
  { id: "staff", label: "Nhân sự AI" },
  { id: "rules", label: "Quy tắc duyệt" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const POLICY_OPTIONS = [
  { value: "auto", label: "Tự động", hint: "Đăng ngay khi dựng xong" },
  { value: "hybrid", label: "Theo điểm QC", hint: "Đạt ngưỡng thì đăng, không thì chờ duyệt" },
  { value: "approve", label: "Chờ duyệt", hint: "Luôn chờ chủ kênh bấm duyệt" },
] as const;

type Params = Awaited<PageProps<"/studio/workflow">["searchParams"]>;
const pickTab = (tab: Params["tab"]): TabId => TABS.find(({ id }) => id === tab)?.id ?? "staff";
const text = (value: Params[string]) => (typeof value === "string" ? value : undefined);

function tabHref(tab: TabId, params: Params) {
  const query = new URLSearchParams();
  if (tab !== "staff") query.set("tab", tab);
  const video = text(params.video);
  if (video) query.set("video", video);
  const search = query.toString();
  return search ? `/studio/workflow?${search}` : "/studio/workflow";
}

export default function WorkflowPage({ searchParams }: PageProps<"/studio/workflow">) {
  return <div className="page-wrap space-y-4">
    <Suspense fallback={<PageHeader title="Quy trình sản xuất" backHref="/studio" />}>
      <WorkflowBody searchParams={searchParams} />
    </Suspense>
  </div>;
}

async function WorkflowBody({ searchParams }: Pick<PageProps<"/studio/workflow">, "searchParams">) {
  const params = await searchParams;
  // Link cũ "Sơ đồ chạy" (?video=… hoặc tab=run) → trang chi tiết video, nơi duy nhất xem/điều khiển một video.
  const video = parseStudioTaskId(params.video);
  if (params.tab === "run" || (!params.tab && video)) redirect(video ? `/videos/${video}` : "/videos");
  const tab = pickTab(params.tab);
  return <>
    <PageHeader title="Quy trình sản xuất" backHref="/studio" />
    <p className="text-base text-muted">Ai trong đoàn phim AI làm gì, dùng model nào, khi nào video được đăng.</p>
    <nav aria-label="Phần quy trình" className="workflow-tabs">
      {TABS.map(({ id, label }) => <Link key={id} href={tabHref(id, params)} aria-current={id === tab ? "page" : undefined}>{label}</Link>)}
    </nav>
    {<Suspense fallback={<p role="status" className="text-base text-muted">Đang tải cấu hình…</p>}><WorkflowConfiguration tab={tab} params={params} /></Suspense>}
  </>;
}


async function WorkflowConfiguration({ tab, params }: { tab: Exclude<TabId, "run">; params: Params }) {
  await connection();
  if (tab === "staff") {
    const [overrides, jobOverrides] = await Promise.all([readWorkforceOverrides(), loadJobOverrides(true)]);
    return <StaffDirectory videoId={parseStudioTaskId(params.video)} overrides={overrides} jobOverrides={jobOverrides} search={text(params.q) ?? ""} />;
  }
  const [thresholds, settings] = await Promise.all([
    loadQcThresholds(true),
    db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, PUBLISH_POLICY_KEY)),
  ]);
  const policies = normalizePublishPolicies(settings[0]?.value);
  return (
    <ActionForm action={saveWorkflowSettings} submitLabel="Lưu quy tắc" className="workflow-rules" buttonClassName="min-h-12 w-full sm:w-auto">
      <fieldset>
        <legend>Khi nào video được đăng</legend>
        <div className="grid gap-3 md:grid-cols-2">
          {CHANNELS.map(({ id, label, field }) => {
            const policy = policies[id] ?? DEFAULT_PUBLISH_POLICY;
            return (
              <div key={id} role="radiogroup" aria-label={label} className="rule-card">
                <p className="font-medium">{label}</p>
                {POLICY_OPTIONS.map((option) => (
                  <label key={option.value} className="rule-option">
                    <input type="radio" name={field} value={option.value} defaultChecked={policy === option.value} />
                    <span><b>{option.label}</b><small>{option.hint}</small></span>
                  </label>
                ))}
              </div>
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend>Ngưỡng điểm QC <small>(0–100, dùng khi chọn “Theo điểm QC”)</small></legend>
        <div className="flex flex-wrap gap-3">
          {THRESHOLD_FIELDS.map(({ key, label }) => (
            <label key={key} className="rule-card grid min-w-0 flex-1 basis-28 gap-1 text-base">
              <span className="text-muted">{label} từ</span>
              <input required name={key} type="number" min="0" max="100" step="any" defaultValue={thresholds[key]} className="rule-number" />
            </label>
          ))}
        </div>
      </fieldset>
    </ActionForm>
  );
}
