import Link from "next/link";
import { connection } from "next/server";
import { isLifeStory } from "@/lib/story/life";
import { videoEditorHref } from "@/lib/studio/editor-href";
import { loadJobOverrides } from "@/lib/ai/job-routing";
import { readWorkforceOverrides, roleEnabled, roleJobViews } from "@/lib/crew/overrides";
import { roleWeekStats } from "@/lib/crew/queries";
import { DEPARTMENT_LABEL, roleById, type CrewRole, type CrewRoleId } from "@/lib/crew/roster";
import { readWorkforceRun, readWorkforceRuns, WORKFORCE_RUN_LIMIT, type WorkforceRun } from "@/lib/crew/workforce-inspector";
import { TITLES, type NodeId } from "@/lib/flow/model";
import { normalizeProgress } from "@/lib/flow/progress";
import { assetLinks } from "@/lib/studio-command";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { ATTEMPT_STATE_LABELS } from "@/lib/studio/task-state";
import { RoleAiEditor } from "./role-ai-editor";
import { WorkforceEventLink } from "./workforce-console";
import { WorkforceDrawer } from "./workforce-drawer";
import { executionElapsedMs, linkedVideoPreview, parseInspectorSelection, recordedRunEvents, timelineHref, workflowRunLink } from "./workforce-inspector-model";
import { recentSuccessRatio } from "./workforce-model";

type InspectorProps = { roleId: CrewRoleId; tab?: unknown; runId?: unknown; implicit?: boolean };

const DATE = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" });
const PERCENT = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 0 });
const MAX_OUTPUT_CHARACTERS = 12_000;
const MAX_PREVIEW_CHARACTERS = 640;
const MILLISECONDS_PER_SECOND = 1_000;
const PRIVATE_OUTPUT_KEYS = new Set(["authorization", "password", "credentials", "token", "accesstoken", "refreshtoken", "secret", "apikey", "cookie", "privatekey"]);

/** Render only the selected role and tab on the authenticated server. */
export async function WorkforceInspector({ roleId, tab, runId, implicit }: InspectorProps) {
  await connection();
  if (!(await isStudioAuthorized())) return null;

  const role = roleById(roleId);
  const selection = parseInspectorSelection(tab, runId);
  return (
    <WorkforceDrawer key={roleId} roleId={roleId} title={role.title} tab={selection.tab} runId={selection.runId} implicit={implicit}>
      {selection.tab === "overview" && <Overview role={role} />}
      {selection.tab === "queue" && <Queue roleId={roleId} />}
      {selection.tab === "performance" && <Performance roleId={roleId} />}
      {selection.tab === "configuration" && <Configuration role={role} />}
      {["execution", "io", "artifacts", "logs"].includes(selection.tab) && <ExecutionTabs role={role} selection={selection} />}
    </WorkforceDrawer>
  );
}

function Overview({ role }: { role: CrewRole }) {
  return (
    <>
      <p className="text-muted">{DEPARTMENT_LABEL[role.department]} · {role.channels.join(", ")}</p>
      <h3 className="font-semibold">Trách nhiệm</h3>
      <ul className="list-disc space-y-1 pl-5">{role.responsibilities.map((item) => <li key={item}>{item}</li>)}</ul>
      <h3 className="font-semibold">Quyền thực thi</h3>
      {role.permissions.length ? <ul className="list-disc space-y-1 pl-5">{role.permissions.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="text-muted">Chưa có quyền riêng được khai báo.</p>}
    </>
  );
}

async function Queue({ roleId }: { roleId: CrewRoleId }) {
  const { pending, recent } = await readWorkforceRuns(roleId);
  const recentFinished = recent.filter((attempt) => attempt.status !== "queued" && attempt.status !== "running");
  return (
    <>
      <h3 className="font-semibold">Đang chạy và đang chờ</h3>
      <p className="text-xs text-muted">Tối đa {WORKFORCE_RUN_LIMIT} lượt, ưu tiên lượt đang chạy.</p>
      <AttemptList attempts={pending} roleId={roleId} empty="Chưa ghi nhận lượt đang chạy hoặc chờ." />
      <h3 className="font-semibold">Lịch sử</h3>
      <p className="text-xs text-muted">Kết quả trong {WORKFORCE_RUN_LIMIT} lượt ghi nhận gần nhất.</p>
      <AttemptList attempts={recentFinished} roleId={roleId} empty="Chưa có lượt kết thúc trong khoảng này." />
    </>
  );
}

type AttemptListProps = {
  attempts: Awaited<ReturnType<typeof readWorkforceRuns>>["pending"];
  roleId: CrewRoleId;
  empty: string;
};

function AttemptList({ attempts, roleId, empty }: AttemptListProps) {
  if (!attempts.length) return <p className="text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {attempts.map((record) => (
        <li key={record.id} className="space-y-1 p-2.5">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <WorkforceEventLink role={roleId} runId={record.id} tab="execution" label={`Việc #${record.id} · Lượt ${record.attempt}`} />
            <span className="text-xs text-muted">{ATTEMPT_STATE_LABELS[record.status]}</span>
          </div>
          {record.model && <p className="break-words text-xs">{record.model}</p>}
          {record.summary && <p className="break-words text-xs text-muted">{record.summary}</p>}
        </li>
      ))}
    </ul>
  );
}

type Selection = ReturnType<typeof parseInspectorSelection>;

async function ExecutionTabs({ role, selection }: { role: CrewRole; selection: Selection }) {
  const run = await readWorkforceRun({ role: role.id, runId: selection.runId });
  if (selection.tab === "io") return <InputOutput role={role} run={run} />;
  if (!run) return <p className="text-muted">{selection.runId === undefined ? "Chưa ghi nhận lượt đang chạy. Chọn một lượt trong Hàng đợi để xem lịch sử." : "Không tìm thấy lượt này trong lịch sử của vai."}</p>;

  if (selection.tab === "execution") return <Execution run={run} />;
  if (selection.tab === "artifacts") return <Artifacts run={run} />;
  return <ExecutionLog run={run} />;
}

type RecordedRun = NonNullable<WorkforceRun>;

function Execution({ run }: { run: RecordedRun }) {
  const elapsed = executionElapsedMs(run.startedAt, run.finishedAt);
  const preview = linkedVideoPreview(run.video);
  const life = isLifeStory(run.project);
  const timeline = preview ? timelineHref(run.role, run.video?.id ?? null, { assetId: preview.assetId, life }) : null;
  const workflow = workflowRunLink(run.runUrl);
  const issue = run.status === "failed" || run.status === "returned";
  return (
    <>
      <ExecutionStatus run={run} elapsed={elapsed} />
      <ExecutionPreview run={run} />
      <dl className="grid grid-cols-2 gap-2 break-words rounded-lg border border-border p-3">
        <dt className="text-muted">Việc / lượt</dt><dd>#{run.id} / {run.attempt}</dd>
        <dt className="text-muted">Trạng thái ghi nhận</dt><dd>{ATTEMPT_STATE_LABELS[run.status]}</dd>
        {run.project && <><dt className="text-muted">Dự án</dt><dd><Link href={`/series/${run.project.id}`} className="underline">{run.project.title}</Link></dd></>}
        {run.episode && <><dt className="text-muted">Tập</dt><dd><Link href={`/chapters/${run.episode.id}`} className="underline">{run.episode.title}</Link></dd></>}
        {workflow && <><dt className="text-muted">Workflow</dt><dd><a href={workflow} className="underline">#{workflow.split("/").pop()}</a></dd></>}
        <dt className="text-muted">Bắt đầu</dt><dd>{run.startedAt ? DATE.format(run.startedAt) : "—"}</dd>
        <dt className="text-muted">Kết thúc</dt><dd>{run.finishedAt ? DATE.format(run.finishedAt) : "—"}</dd>
      </dl>
      {run.video && <nav aria-label="Điều phối lượt việc" className="flex flex-wrap gap-3 text-gold">
        <Link href={`/videos/${run.video.id}`} className="underline">Tiến trình video</Link>
        <Link href={`/studio/tasks?task=${run.video.id}#task-detail`} className="underline">Chi tiết task</Link>
        {timeline && <Link href={timeline} className="btn-secondary">Mở timeline bản xuất #{preview?.assetId}</Link>}
      </nav>}
      {issue && <div className="rounded-md border border-red-400/25 p-2"><p>{run.summary || "Chưa có nội dung lỗi."}</p><p className="mt-1 text-xs text-muted">Studio chưa hỗ trợ chạy lại trực tiếp lượt này.</p></div>}
      <ExecutionEvents run={run} />
      <LinkedVideoProgress run={run} />
      {!run.video && run.videoId !== null && <p className="text-muted">Video #{run.videoId} không còn trong Studio.</p>}
    </>
  );
}

function ExecutionStatus({ run, elapsed }: { run: RecordedRun; elapsed: number | null }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">{[run.model, run.episode?.title].filter(Boolean).join(" · ")}</p>
        <span className="rounded bg-surface-3 px-2 py-1 text-xs text-accent-2">{ATTEMPT_STATE_LABELS[run.status]}</span>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-xs">
        <div className="rounded-lg bg-surface-2 p-2"><dt className="text-muted">Thời gian đo</dt>
          <dd className="mt-1 font-medium">{elapsed === null ? "—" : `${(elapsed / MILLISECONDS_PER_SECOND).toFixed(1)} s`}</dd></div>
        <div className="rounded-lg bg-surface-2 p-2"><dt className="text-muted">Mốc đã ghi</dt>
          <dd className="mt-1 font-medium">{recordedRunEvents(run).length}</dd></div>
        <div className="rounded-lg bg-surface-2 p-2"><dt className="text-muted">Lượt thử</dt>
          <dd className="mt-1 font-medium">#{run.attempt}</dd></div>
      </dl>
    </div>
  );
}

function ExecutionPreview({ run }: { run: RecordedRun }) {
  const media = linkedVideoPreview(run.video);
  const savedOutput = recordedOutputJson(run.output);
  if (!media && savedOutput) return (
    <section aria-label="Đầu ra đã lưu" className="space-y-2 rounded-lg border border-border bg-surface-2 p-3">
      <h3 className="font-semibold">Đầu ra đã lưu</h3>
      <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-all text-xs">{savedOutput.slice(0, MAX_PREVIEW_CHARACTERS)}</pre>
    </section>
  );
  return (
    <figure className="overflow-hidden rounded-lg border border-border bg-surface">
      {media ? <video key={media.assetId} controls preload="none" src={media.src} poster={media.poster} className="aspect-video w-full bg-black" />
        : <p className="p-3 text-muted">Lượt này chưa có bản xuất video để xem.</p>}
      {media && <figcaption className="px-3 py-2 text-xs text-muted">Video liên kết · bản xuất hiện tại #{media.assetId}</figcaption>}
    </figure>
  );
}

function ExecutionEvents({ run }: { run: RecordedRun }) {
  const events = recordedRunEvents(run);
  return (
    <section className="space-y-2 rounded-lg border border-border p-3">
      <h3 className="font-semibold">Sự kiện của lượt</h3>
      {!events.length && <p className="text-xs text-muted">Chưa ghi mốc bắt đầu hoặc kết thúc.</p>}
      <ol className="space-y-2 border-l border-border pl-3 text-xs">
        {events.map(({ at, state }) => (
          <li key={`${state}-${at.toISOString()}`} className="flex flex-wrap justify-between gap-1">
            <span>{state === "started" ? "Bắt đầu" : ATTEMPT_STATE_LABELS[state]}</span>
            <time dateTime={at.toISOString()} className="text-muted">{DATE.format(at)}</time>
          </li>
        ))}
      </ol>
    </section>
  );
}

function LinkedVideoProgress({ run }: { run: RecordedRun }) {
  if (!run.video) return null;
  const snapshot = normalizeProgress(run.videoProgress);
  const progress = Object.entries(snapshot.steps).flatMap(([node, step]) => {
    const part = step.long;
    if (!part || !Number.isSafeInteger(part.done) || !Number.isSafeInteger(part.total) ||
        part.total < 1 || part.done < 0 || part.done > part.total) return [];
    return [{ node, label: TITLES[node as NodeId] ?? node, done: part.done, total: part.total }];
  });
  if (!progress.length) return <p className="text-xs text-muted">Chưa có bộ đếm tiến độ cho video liên kết.</p>;
  return (
    <section className="space-y-2 rounded-lg border border-border p-3">
      <h3 className="font-semibold">Tiến độ hiện tại của video liên kết</h3>
      {progress.map(({ node, label, done, total }) => (
        <div key={node} className="space-y-1 text-xs">
          <div className="flex justify-between gap-2"><span>{label}</span><span>{done}/{total}</span></div>
          <progress aria-label={label} className="h-1.5 w-full accent-gold" value={done} max={total} />
        </div>
      ))}
    </section>
  );
}

function recordedOutputJson(output: unknown): string {
  if (output === null || output === undefined) return "";
  return JSON.stringify(output, (key, value) =>
    PRIVATE_OUTPUT_KEYS.has(key.replaceAll(/[_-]/g, "").toLowerCase()) ? "[ẩn]" : value, 2) ?? "";
}

function InputOutput({ role, run }: { role: CrewRole; run: WorkforceRun }) {
  const savedOutput = recordedOutputJson(run?.output);

  return (
    <>
      <h3 className="font-semibold">Đầu vào theo hồ sơ vai</h3>
      <p>{role.input}</p>
      <p className="text-xs text-muted">Nhật ký lượt việc chưa lưu nội dung yêu cầu gửi AI.</p>
      <h3 className="font-semibold">Đầu ra ghi nhận{run ? ` · #${run.id}` : ""}</h3>
      {run?.summary && <p className="whitespace-pre-wrap break-words">{run.summary}</p>}
      {savedOutput ? (
        <>
          <pre className="max-h-80 overflow-auto rounded-lg border border-border p-2 text-xs">{savedOutput.slice(0, MAX_OUTPUT_CHARACTERS)}</pre>
          {savedOutput.length > MAX_OUTPUT_CHARACTERS && <p className="text-xs text-muted">Đang hiển thị phần đầu của bản ghi.</p>}
        </>
      ) : !run?.summary && <p className="text-muted">Chưa có đầu ra đã lưu cho lượt này.</p>}
    </>
  );
}

function Artifacts({ run }: { run: RecordedRun }) {
  const assets = run.video ? assetLinks(run.video.id, run.video.assets) : [];
  const media = linkedVideoPreview(run.video);

  return (
    <>
      <p className="text-muted">Tài nguyên hiện tại của video liên kết. Nhật ký không gắn phiên bản tài nguyên với từng lượt AI.</p>
      {run.video && <p>{run.videoTitle ?? `Video #${run.video.id}`}</p>}
      {assets.length ? <ul className="space-y-2">{assets.map(({ label, href }) => <li key={href}><a href={href} className="text-gold underline">{label}</a></li>)}</ul>
        : <p className="text-muted">Chưa có tệp khả dụng cho video liên kết.</p>}
      {run.video && media && <><ExecutionPreview run={run} /><Link className="btn-secondary inline-flex" href={videoEditorHref({ videoId: run.video.id, life: isLifeStory(run.project), query: { v: media.assetId } })}>Mở xưởng chỉnh video</Link></>}
    </>
  );
}

function ExecutionLog({ run }: { run: RecordedRun }) {
  const workflow = workflowRunLink(run.runUrl);
  return (
    <>
      <h3 className="font-semibold">Ghi chú lưu cho việc #{run.id}</h3>
      <p className="whitespace-pre-wrap break-words text-muted">{run.summary ?? "Chưa có ghi chú cho lượt này."}</p>
      {workflow && <a className="text-gold underline" href={workflow} target="_blank" rel="noreferrer">Mở workflow trên GitHub</a>}
      <p className="text-xs text-muted">Studio chỉ lưu ghi chú của lượt việc. Nhật ký chi tiết có trong workflow nếu có liên kết.</p>
    </>
  );
}

async function Performance({ roleId }: { roleId: CrewRoleId }) {
  const [stats, attempts] = await Promise.all([roleWeekStats(roleId), readWorkforceRuns(roleId)]);
  const ratio = recentSuccessRatio(attempts.recent.map(({ status }) => status));
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 rounded-lg border border-border p-3">
        <dt className="text-muted">Việc / 7 ngày</dt><dd>{stats.jobs}</dd>
        <dt className="text-muted">Thời gian trung bình</dt><dd>{stats.avgMinutes > 0 ? `${stats.avgMinutes.toFixed(1)} phút` : "—"}</dd>
        <dt className="text-muted">Điểm trung bình</dt><dd>{stats.avgScore ?? "—"}</dd>
        <dt className="text-muted">Thành công gần đây</dt><dd>{ratio ? `${PERCENT.format(ratio.successful / ratio.attempts)} · ${ratio.successful}/${ratio.attempts}` : "—"}</dd>
      </dl>
      <p className="text-xs text-muted">Tỉ lệ thành công tính trên các lượt có kết quả trong {WORKFORCE_RUN_LIMIT} lượt gần nhất.</p>
    </>
  );
}

async function Configuration({ role }: { role: CrewRole }) {
  const [overrides, jobOverrides] = await Promise.all([readWorkforceOverrides(), loadJobOverrides(true)]);
  return (
    <>
      <RoleAiEditor role={role.id} jobs={roleJobViews(role.id, jobOverrides)}
        optional={Boolean(role.optional)} initialEnabled={roleEnabled(role.id, overrides)} initialClipLimit={overrides[role.id]?.limit} />
      <p className="text-xs text-muted">Studio chưa có cấu hình prompt hệ thống hoặc giới hạn chạy đồng thời riêng cho vai.</p>
    </>
  );
}
