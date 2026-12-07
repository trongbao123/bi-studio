import "./workflow.css";
import Link from "next/link";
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

const TABS = [
  { id: "run", label: "Sơ đồ chạy" },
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
const pickTab = (tab: Params["tab"]): TabId => TABS.find(({ id }) => id === tab)?.id ?? "run";
const text = (value: Params[string]) => (typeof value === "string" ? value : undefined);

function tabHref(tab: TabId, params: Params) {
  const query = new URLSearchParams();
  if (tab !== "run") query.set("tab", tab);
  const video = text(params.video);
  if (video) query.set("video", video);
  const search = query.toString();
  return search ? `/studio/workflow?${search}` : "/studio/workflow";
}

export default function WorkflowPage({ searchParams }: PageProps<"/studio/workflow">) {
  return <div className="space-y-3">
    <Suspense fallback={<header><h1 className="text-xl font-semibold">Quy trình sản xuất</h1></header>}>
      <WorkflowBody searchParams={searchParams} />
    </Suspense>
  </div>;
}

async function WorkflowBody({ searchParams }: Pick<PageProps<"/studio/workflow">, "searchParams">) {
  const params = await searchParams;
  const tab = pickTab(params.tab);
  return <>
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Quy trình sản xuất</h1>
        <p className="text-sm text-muted">Video chạy qua đoàn phim AI thế nào, ai làm gì, khi nào được đăng.</p></div>
      <nav aria-label="Phần quy trình" className="workflow-tabs">
        {TABS.map(({ id, label }) => <Link key={id} href={tabHref(id, params)} aria-current={id === tab ? "page" : undefined}>{label}</Link>)}
      </nav>
    </header>
    {tab === "run" && <WorkflowGraph params={params} />}
    {tab !== "run" && <Suspense fallback={<p role="status" className="text-sm text-muted">Đang tải cấu hình…</p>}><WorkflowConfiguration tab={tab} params={params} /></Suspense>}
  </>;
}

function WorkflowGraph({ params }: { params: Params }) {
  const videoId = parseStudioTaskId(params.video);
  if (params.video !== undefined && videoId === undefined) return <p role="status">Mã bản dựng không hợp lệ.</p>;
  return <Suspense fallback={<p role="status">Đang tải sơ đồ chạy…</p>}><CrewWorkflow videoId={videoId} pathname="/studio/workflow" search={text(params.q)} /></Suspense>;
}

async function WorkflowConfiguration({ tab, params }: { tab: Exclude<TabId, "run">; params: Params }) {
  await connection();
  if (tab === "staff") {
    const overrides = await readWorkforceOverrides();
    return <StaffDirectory videoId={parseStudioTaskId(params.video)} overrides={overrides} search={text(params.q) ?? ""} />;
  }
  const [thresholds, settings] = await Promise.all([
    loadQcThresholds(true),
    db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, PUBLISH_POLICY_KEY)),
  ]);
  const policies = normalizePublishPolicies(settings[0]?.value);
  return (
    <ActionForm action={saveWorkflowSettings} submitLabel="Lưu quy tắc" className="workflow-rules">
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
            <label key={key} className="rule-card grid w-40 gap-1 text-sm">
              <span className="text-muted">{label} từ</span>
              <input required name={key} type="number" min="0" max="100" step="any" defaultValue={thresholds[key]} className="rule-number" />
            </label>
          ))}
        </div>
      </fieldset>
    </ActionForm>
  );
}
