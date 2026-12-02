import Link from "next/link";
import { connection } from "next/server";
import { crewRoutes, readWorkforceOverrides, roleEnabled } from "@/lib/crew/overrides";
import { roleWeekStats } from "@/lib/crew/queries";
import { DEPARTMENT_LABEL, roleById, type CrewRole, type CrewRoleId } from "@/lib/crew/roster";
import { readWorkforceRun, readWorkforceRuns, WORKFORCE_RUN_LIMIT, type WorkforceRun } from "@/lib/crew/workforce-inspector";
import { assetLinks } from "@/lib/studio-command";
import { isStudioAuthorized } from "@/lib/studio-auth";
import { ATTEMPT_STATE_LABELS } from "@/lib/studio/task-state";
import { RoleAiEditor } from "./role-ai-editor";
import { WorkforceEventLink } from "./workforce-console";
import { WorkforceDrawer } from "./workforce-drawer";
import { executionElapsedMs, parseInspectorSelection, timelineHref, workflowRunLink } from "./workforce-inspector-model";
import { recentSuccessRatio } from "./workforce-model";

type InspectorProps = { roleId: CrewRoleId; tab?: unknown; runId?: unknown };

const DATE = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" });
const PERCENT = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 0 });
const MAX_OUTPUT_CHARACTERS = 12_000;
const MILLISECONDS_PER_SECOND = 1_000;
const PRIVATE_OUTPUT_KEYS = new Set(["authorization", "password", "credentials", "token", "accesstoken", "refreshtoken", "secret", "apikey", "cookie", "privatekey"]);

/** Render only the selected role and tab on the authenticated server. */
export async function WorkforceInspector({ roleId, tab, runId }: InspectorProps) {
  await connection();
  if (!(await isStudioAuthorized())) return null;

  const role = roleById(roleId);
  const selection = parseInspectorSelection(tab, runId);
  return (
    <WorkforceDrawer key={roleId} title={role.title} tab={selection.tab}>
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
  if (!run) return <p className="text-muted">{selection.runId === undefined ? "Chưa ghi nhận lượt đang chạy. Chọn một lượt trong Queue để xem lịch sử." : "Không tìm thấy lượt này trong lịch sử của vai."}</p>;

  if (selection.tab === "execution") return <Execution run={run} />;
  if (selection.tab === "artifacts") return <Artifacts run={run} />;
  return <ExecutionLog run={run} />;
}

type RecordedRun = NonNullable<WorkforceRun>;

function Execution({ run }: { run: RecordedRun }) {
  const elapsed = executionElapsedMs(run.startedAt, run.finishedAt);
  const timeline = timelineHref(run.role, run.video?.id ?? null);
  const workflow = workflowRunLink(run.runUrl);
  const issue = run.status === "failed" || run.status === "returned";
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 break-words rounded-lg border border-border p-3">
        <dt className="text-muted">Việc / lượt</dt><dd>#{run.id} / {run.attempt}</dd>
        <dt className="text-muted">Trạng thái ghi nhận</dt><dd>{ATTEMPT_STATE_LABELS[run.status]}</dd>
        <dt className="text-muted">Model đã thực thi</dt><dd>{run.model ?? "Chưa ghi nhận"}</dd>
        {run.project && <><dt className="text-muted">Dự án</dt><dd><Link href={`/series/${run.project.id}`} className="underline">{run.project.title}</Link></dd></>}
        {run.episode && <><dt className="text-muted">Tập</dt><dd><Link href={`/chapters/${run.episode.id}`} className="underline">{run.episode.title}</Link></dd></>}
        {workflow && <><dt className="text-muted">Workflow</dt><dd><a href={workflow} className="underline">#{workflow.split("/").pop()}</a></dd></>}
        <dt className="text-muted">Bắt đầu</dt><dd>{run.startedAt ? DATE.format(run.startedAt) : "—"}</dd>
        <dt className="text-muted">Kết thúc</dt><dd>{run.finishedAt ? DATE.format(run.finishedAt) : "—"}</dd>
        <dt className="text-muted">Thời gian đã đo</dt><dd>{elapsed === null ? "—" : `${(elapsed / MILLISECONDS_PER_SECOND).toFixed(1)} giây`}</dd>
      </dl>
      {run.video && <nav aria-label="Điều phối lượt việc" className="flex flex-wrap gap-3 text-gold">
        <Link href={`/videos/${run.video.id}`} className="underline">Tiến trình video</Link>
        <Link href={`/studio/tasks?task=${run.video.id}#task-detail`} className="underline">Chi tiết task</Link>
        {timeline && <Link href={timeline} className="underline">Mở timeline</Link>}
      </nav>}
      {issue && <div className="rounded-md border border-red-400/25 p-2"><p>{run.summary || "Chưa có nội dung lỗi."}</p><p className="mt-1 text-xs text-muted">Studio chưa hỗ trợ chạy lại trực tiếp lượt này.</p></div>}
      <p className="text-xs text-muted">Sổ thực thi chưa ghi ID worker, tiến độ, phân cảnh và phụ thuộc riêng cho lượt này.</p>
      {!run.video && run.videoId !== null && <p className="text-muted">Video #{run.videoId} không còn trong Studio.</p>}
    </>
  );
}

function InputOutput({ role, run }: { role: CrewRole; run: WorkforceRun }) {
  const recordedOutputJson = run?.output === null || run?.output === undefined ? "" : JSON.stringify(run.output, (key, value) =>
    PRIVATE_OUTPUT_KEYS.has(key.replaceAll(/[_-]/g, "").toLowerCase()) ? "[ẩn]" : value, 2);

  return (
    <>
      <h3 className="font-semibold">Đầu vào theo hồ sơ vai</h3>
      <p>{role.input}</p>
      <p className="text-xs text-muted">Nhật ký lượt việc chưa lưu nội dung yêu cầu gửi AI.</p>
      <h3 className="font-semibold">Đầu ra ghi nhận{run ? ` · #${run.id}` : ""}</h3>
      {recordedOutputJson ? (
        <>
          <pre className="max-h-80 overflow-auto rounded-lg border border-border p-2 text-xs">{recordedOutputJson.slice(0, MAX_OUTPUT_CHARACTERS)}</pre>
          {recordedOutputJson.length > MAX_OUTPUT_CHARACTERS && <p className="text-xs text-muted">Đang hiển thị phần đầu của bản ghi.</p>}
        </>
      ) : <p className="text-muted">Chưa có đầu ra đã lưu cho lượt này.</p>}
    </>
  );
}

function Artifacts({ run }: { run: RecordedRun }) {
  const assets = run.video ? assetLinks(run.video.id, run.video.assets) : [];
  const longVideo = assets.find(({ href }) => href.includes("/long.mp4?"));
  return (
    <>
      <p className="text-muted">Tài nguyên hiện tại của video liên kết. Nhật ký không gắn phiên bản tài nguyên với từng lượt AI.</p>
      {run.video && <p>{run.videoTitle ?? `Video #${run.video.id}`}</p>}
      {assets.length ? <ul className="space-y-2">{assets.map(({ label, href }) => <li key={href}><a href={href} className="text-gold underline">{label}</a></li>)}</ul>
        : <p className="text-muted">Chưa có tệp khả dụng cho video liên kết.</p>}
      {run.video && longVideo && <Link className="btn-secondary inline-flex" href={`/studio/edit/${run.video.id}`}>Mở xưởng chỉnh video</Link>}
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
  const overrides = await readWorkforceOverrides();
  return (
    <>
      <RoleAiEditor role={role.id} initialRoutes={crewRoutes(role.id, overrides)} hasTextChain={role.models.length > 0}
        optional={Boolean(role.optional)} initialEnabled={roleEnabled(role.id, overrides)} initialClipLimit={overrides[role.id]?.limit} inDrawer />
      <p className="text-xs text-muted">Studio chưa có cấu hình prompt hệ thống hoặc giới hạn chạy đồng thời riêng cho vai.</p>
    </>
  );
}
