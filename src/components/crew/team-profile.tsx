import Link from "next/link";
import { Activity, AlertTriangle, ArrowLeft, CheckCircle2, Clock3, ListChecks, ShieldCheck, Zap } from "lucide-react";
import { CAUSE_LABELS } from "@/lib/ai/constants/trace.constant";
import type { RoleProfileData } from "@/lib/crew/team-profile-query";
import { DEPARTMENT_LABEL } from "@/lib/crew/roster";
import { roleStatus, scoreVerdict, teamTitle } from "@/lib/crew/team-model";
import { ATTEMPT_STATE_LABELS } from "@/lib/studio/task-state";
import { LevelTone } from "./enums/LevelTone.enum";
import { RoleAiEditor } from "./role-ai-editor";
import { formatCount, formatDateTime, formatDurationMs, formatPercent, MISSING } from "./team-format";
import { Card, Kpi, LEVEL_ICON, StateBlock, StatusChip, Unmeasured } from "./team-parts";

/** Lớp màu chip theo trạng thái việc `crew_jobs`. */
const JOB_TONE: Record<RoleProfileData["jobs"][number]["status"], string> = { queued: "ag-idle", running: "ag-run", done: "ag-ok", returned: "ag-warn", failed: "ag-bad", skipped: "ag-idle" };

/** Id vai vẽ ảnh: chuỗi hiện là chuỗi vẽ ảnh trong cài đặt, không phải chuỗi viết prompt. */
const IMAGE_ARTIST_ID = "image-artist";

/** Dấu nối các mục trong một dòng. */
const JOINER = " · ";

/** Số cột điểm tối đa ở biểu đồ điểm gần đây. */
const SCORE_BARS_LIMIT = 7;

/** Mili giây trong một phút. */
const MS_PER_MINUTE = 60_000;

/**
 * Cột "Sẵn sàng làm việc": các điều kiện đo được của vai.
 * @param props - dữ liệu hồ sơ
 * @param props.data - dữ liệu hồ sơ
 * @returns thẻ sẵn sàng
 */
function ReadinessCard({ data }: { data: RoleProfileData }) {
  const { facts } = data;
  const rows: { level: LevelTone; title: string; detail: string }[] = [];
  if (facts.limited) rows.push({ level: LevelTone.Warn, title: "Nguồn AI chính hết lượt", detail: "Việc mới sẽ rơi sang nguồn dự phòng hoặc chờ tới giờ mở lại." });
  if (facts.issueNote) rows.push({ level: LevelTone.Bad, title: "Lỗi gần nhất trong 24 giờ", detail: facts.issueNote });
  if (facts.chain && facts.chain.fallbackCount > 0) rows.push({ level: LevelTone.Ok, title: `Có ${facts.chain.fallbackCount} nguồn dự phòng`, detail: "Nguồn chính lỗi thì sang nguồn kế." });
  if (facts.chain && facts.chain.fallbackCount === 0) rows.push({ level: LevelTone.Warn, title: "Không có nguồn dự phòng", detail: "Nguồn chính lỗi thì việc dừng chờ." });
  if (!facts.enabled) rows.push({ level: LevelTone.Warn, title: "Vai đang tắt", detail: "Việc mới của vai này sẽ chờ tới khi bật lại." });

  return (
    <Card title="Sẵn sàng làm việc" icon={ShieldCheck}>
      {rows.length === 0 ? <StateBlock title="Không có gì cần lưu ý">Vai chạy công cụ trên máy, không dùng nguồn AI bên ngoài.</StateBlock> : (
        <ul className="ag-ready">
          {rows.map((row) => {
            const Icon = LEVEL_ICON[row.level] ?? CheckCircle2;

            return <li key={row.title}><span className={`ag-ic ag-${row.level}`}><Icon className="ag-i" aria-hidden="true" /></span><div><p className="ag-b">{row.title}</p><p className="ag-t3 ag-mute">{row.detail}</p></div></li>;
          })}
        </ul>
      )}
    </Card>
  );
}

/**
 * Thẻ chân dung và thông tin cố định của vai.
 * @param props - dữ liệu hồ sơ
 * @param props.data - dữ liệu hồ sơ
 * @returns thẻ chân dung
 */
function PortraitCard({ data }: { data: RoleProfileData }) {
  const { role, facts } = data;
  const status = roleStatus(facts);

  return (
    <section className="ag-card">
      <div className="ag-portrait">
        <p className="ag-t3 ag-mute">{DEPARTMENT_LABEL[role.department]}</p>
        <h2 className="ag-b">{teamTitle(role.id)}</h2>
        <p className="ag-t3 ag-mute">{role.title}</p>
        <StatusChip status={status} />
      </div>
      <div className="ag-facts">
        <div><span>Phòng</span><b>{DEPARTMENT_LABEL[role.department]}</b></div>
        <div><span>Phụ trách kênh</span><b>{role.channels.join(JOINER)}</b></div>
        <div><span>Model chính</span><b>{facts.chain ? facts.chain.primary : "Công cụ chuyên dụng"}</b></div>
        <div><span>Ngưỡng điểm</span><b>{facts.thresholdNote ?? "không có"}</b></div>
        <div><span>Hiện làm</span><b>{facts.running ? (facts.running.title ?? "Đang chạy") : "Không có việc"}</b></div>
      </div>
    </section>
  );
}

/**
 * Thẻ chuỗi nguồn AI và danh sách việc của vai.
 * @param props - dữ liệu hồ sơ
 * @param props.data - dữ liệu hồ sơ
 * @returns thẻ chuỗi AI
 */
function ChainCard({ data }: { data: RoleProfileData }) {
  const { chain, jobRows, role } = data;

  return (
    <Card title={role.id === IMAGE_ARTIST_ID ? "Nguồn vẽ ảnh và dự phòng" : "Model và nguồn dự phòng"} icon={Zap} hint="Thử từ trên xuống, nguồn nào hết lượt thì sang nguồn kế">
      {chain.length === 0 ? <p className="ag-pad ag-t3 ag-mute">Vai này không dùng chuỗi AI văn bản. {role.tools.join(JOINER)}</p> : (
        <ol className="ag-chain">
          {chain.map((route, index) => (
            <li key={`${index}-${route}`} className={`ag-cn ${index === 0 ? "ag-main" : ""}`}>
              <span className="ag-ord">{index + 1}</span>
              <div className="ag-nm"><b>{route}</b><span className="ag-t3 ag-mute">{index === 0 ? "model chính" : `dự phòng ${index}`}</span></div>
            </li>
          ))}
        </ol>
      )}
      <div className="ag-cfoot">
        <Link href="/studio/ai" className="ag-ghostbtn ag-sm"><ListChecks className="ag-i" aria-hidden="true" />Sửa chuỗi ở trang Chuỗi AI</Link>
      </div>
      {jobRows.length > 0 ? (
        <div className="ag-jobs">
          <p className="ag-t3 ag-mute ag-pad">Việc của vai này</p>
          {jobRows.map((job) => (
            <div key={job.id} className="ag-jb">
              <div><p className="ag-b">{job.label}</p><p className="ag-t3 ag-mute">{job.id}</p></div>
              <div className="ag-chs">{job.localEngine ? <span className="ag-mchip">Máy nhà · {job.localEngine}</span> : job.routes.map((route, index) => <span key={`${index}-${route}`} className="ag-mchip">{route}</span>)}</div>
              <Link href="/studio/ai" className="ag-ghostbtn ag-sm">Sửa</Link>
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  );
}

/**
 * Thẻ prompt hệ thống: chưa lưu theo vai nên nói rõ, không bịa nội dung.
 * @returns thẻ prompt và giới hạn
 */
function PromptCard() {
  return (
    <Card title="Prompt hệ thống và giới hạn" icon={ListChecks} hint={<span className="ag-chip ag-warn"><i />Chưa lưu theo vai</span>}>
      <div className="ag-prompt">
        <p>Prompt của từng việc được dựng ở bước thực thi (kho prompt), chưa có bản cấu hình riêng theo vai.</p>
        <p>Giới hạn chạy đồng thời theo vai cũng chưa có cấu hình.</p>
      </div>
    </Card>
  );
}

/**
 * Thẻ việc đang làm của vai.
 * @param props - dữ liệu hồ sơ và mốc thời gian
 * @param props.data - dữ liệu hồ sơ
 * @param props.now - mốc "bây giờ"
 * @returns thẻ việc đang làm
 */
function RunningCard({ data, now }: { data: RoleProfileData; now: Date }) {
  const running = data.facts.running;
  const elapsed = running?.startedAt ? formatDurationMs(now.getTime() - running.startedAt.getTime()) : null;

  return (
    <Card title="Việc đang làm" icon={Clock3}>
      {running ? (
        <div className="ag-pad">
          <div className="ag-work"><p className="ag-wt">{running.title ?? "Đang chạy"}</p>{running.summary ? <p className="ag-t3 ag-mute">{running.summary}</p> : null}{elapsed ? <p className="ag-t3 ag-mute">đã chạy {elapsed}</p> : null}</div>
        </div>
      ) : <StateBlock title="Không có việc đang chạy">Vai đang rảnh.</StateBlock>}
    </Card>
  );
}

/**
 * Thẻ lỗi gần đây của vai từ nhật ký lượt gọi.
 * @param props - dữ liệu hồ sơ
 * @param props.data - dữ liệu hồ sơ
 * @returns thẻ lỗi gần đây
 */
function ErrorsCard({ data }: { data: RoleProfileData }) {
  return (
    <Card title="Lỗi gần đây" icon={AlertTriangle} hint={`${data.recentErrors.length} lỗi`}>
      <ErrorsBody data={data} />
    </Card>
  );
}

/**
 * Phần thân thẻ lỗi: báo không đọc được, rỗng hoặc danh sách lỗi.
 * @param props - dữ liệu hồ sơ
 * @param props.data - dữ liệu hồ sơ
 * @returns nội dung thẻ lỗi
 */
function ErrorsBody({ data }: { data: RoleProfileData }) {
  if (!data.logOk) return <StateBlock title="Chưa đọc được nhật ký lượt gọi" alert>Kiểm tra kết nối cơ sở dữ liệu.</StateBlock>;
  if (data.recentErrors.length === 0) return <StateBlock title="Chưa có lỗi nào">Nhật ký lượt gọi ghi từ khi bật theo dõi; chưa thấy lỗi trong 7 ngày.</StateBlock>;

  return (
    <ul className="ag-errs">
      {data.recentErrors.map((call) => (
        <li key={`${call.at.toISOString()}-${call.job}`}>
          <span className="ag-ai ag-bad"><AlertTriangle className="ag-i" aria-hidden="true" /></span>
          <div>
            <p className="ag-b">{call.cause ? CAUSE_LABELS[call.cause] : "Lỗi"} <span className="ag-t3 ag-mute">· {formatDateTime(call.at)}</span></p>
            <p className="ag-t3 ag-mute">{call.errorMessage ?? "Không có thông điệp lỗi."}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Thẻ điểm các lượt chấm gần đây so với ngưỡng.
 * @param props - dữ liệu hồ sơ
 * @param props.data - dữ liệu hồ sơ
 * @returns thẻ điểm, hoặc giải thích khi vai không chấm
 */
function ScoreCard({ data }: { data: RoleProfileData }) {
  const scored = data.jobs.filter((job) => job.score !== null).slice(0, SCORE_BARS_LIMIT).reverse();
  const threshold = data.facts.threshold;
  const verdict = scoreVerdict(data.stats.avgScore, threshold);

  return (
    <Card title="Điểm chất lượng gần đây" icon={Activity} hint={threshold === null ? undefined : `Ngưỡng ${data.facts.thresholdNote}`}>
      {scored.length === 0 ? <StateBlock title="Vai này chưa có điểm">Chất lượng được theo dõi gián tiếp qua tỉ lệ trả về và lỗi.</StateBlock> : (
        <div className="ag-pad">
          <div className="ag-sc-bars">
            {scored.map((job) => {
              const score = Math.round(job.score ?? 0);
              const belowThreshold = threshold !== null && score < threshold;
              const toneClass = belowThreshold ? "ag-w" : "";

              return <div key={job.id} className="ag-c"><b>{score}</b><i className={toneClass} style={{ height: `${Math.max(score, 4)}%` }} /></div>;
            })}
          </div>
          <p className="ag-t3 ag-mute">Điểm TB 7 ngày {data.stats.avgScore === null ? MISSING : Math.round(data.stats.avgScore)} · {verdict.label}</p>
        </div>
      )}
    </Card>
  );
}

/**
 * Bảng 20 việc gần nhất; token và điểm theo bước chưa ghi nên hiện "—" kèm giải thích.
 * @param props - dữ liệu hồ sơ
 * @param props.data - dữ liệu hồ sơ
 * @returns thẻ lịch sử việc
 */
function HistoryCard({ data }: { data: RoleProfileData }) {
  return (
    <Card title="20 việc gần nhất" icon={Clock3} hint="việc gần nhất của vai">
      {data.jobs.length === 0 ? <StateBlock title="Chưa có lượt việc nào">Vai này sẽ hiện ở đây sau lần chạy đầu tiên.</StateBlock> : (
        <table className="ag-tbl">
          <thead><tr><th>Việc</th><th>Kết quả</th><th className="ag-hide-s">Model</th><th className="ag-num">Điểm</th><th className="ag-num ag-hide-s">Thời gian</th><th className="ag-num ag-hide-m">Token</th></tr></thead>
          <tbody>
            {data.jobs.map((job) => {
              const minutes = job.startedAt && job.finishedAt ? (job.finishedAt.getTime() - job.startedAt.getTime()) / MS_PER_MINUTE : null;

              return (
                <tr key={job.id}>
                  <td>{job.videoId ? <Link href={`/videos/${job.videoId}`} className="ag-b">Video #{job.videoId}</Link> : <span className="ag-mute">Không gắn video</span>}{job.summary ? <p className="ag-t3 ag-mute ag-clamp1">{job.summary}</p> : null}</td>
                  <td><span className={`ag-chip ${JOB_TONE[job.status]}`}><i />{ATTEMPT_STATE_LABELS[job.status]}</span></td>
                  <td className="ag-hide-s ag-t3">{job.model ?? MISSING}</td>
                  <td className="ag-num">{job.score === null ? MISSING : Math.round(job.score)}</td>
                  <td className="ag-num ag-hide-s">{minutes === null ? MISSING : formatDurationMs(minutes * MS_PER_MINUTE)}</td>
                  <td className="ag-num ag-hide-m">{MISSING}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="ag-foot"><Unmeasured reason="token từng bước chưa được ghi theo việc" /><Link href="/studio/ai/trace">Xem trong Theo dõi AI</Link></div>
    </Card>
  );
}

/**
 * Hồ sơ đầy đủ của một vai chính hoặc phụ trợ.
 * @param props - dữ liệu hồ sơ và mốc thời gian
 * @param props.data - dữ liệu hồ sơ
 * @param props.now - mốc "bây giờ"
 * @returns trang hồ sơ vai
 */
export function TeamProfile({ data, now }: { data: RoleProfileData; now: Date }) {
  const { role, stats, facts } = data;
  const returnRate = stats.jobs === 0 ? null : stats.returnRate;
  const avgMinutes = stats.avgMinutes ? stats.avgMinutes * MS_PER_MINUTE : null;
  const canConfigure = Boolean(role.optional) || role.id === "video-artist";

  return (
    <div className="ag-page">
      <header className="ag-pagehead">
        <div className="ag-hello">
          <Link href="/studio/ai/team" className="ag-back"><ArrowLeft className="ag-i" aria-hidden="true" />Đội AI</Link>
          <h1 className="ag-t1">{teamTitle(role.id)}</h1>
          <p className="ag-t3 ag-mute">{DEPARTMENT_LABEL[role.department]} · {role.title} · mã vai {role.id}</p>
        </div>
      </header>
      <div className="ag-pgrid">
        <div className="ag-main"><PortraitCard data={data} /><ReadinessCard data={data} />
          {canConfigure ? <Card title="Cấu hình vai" icon={ShieldCheck}><div className="ag-pad"><RoleAiEditor role={role.id} jobs={data.jobRows.map((job) => ({ job: job.id, label: job.label, chain: job.localEngine ?? job.routes.join(" → ") }))} optional={Boolean(role.optional)} initialEnabled={facts.enabled} initialClipLimit={data.override?.limit} /></div></Card> : null}
        </div>
        <div className="ag-main"><ChainCard data={data} /><PromptCard /></div>
        <div className="ag-c3"><RunningCard data={data} now={now} /><ErrorsCard data={data} /><ScoreCard data={data} /></div>
      </div>
      <div className="ag-pstat">
        <Kpi label="Việc xong 7 ngày" value={formatCount(facts.done7d)} />
        <Kpi label="Thời gian TB / việc" value={formatDurationMs(avgMinutes)} />
        <Kpi label="Tỉ lệ trả về" value={formatPercent(returnRate)} />
        <Kpi label="Lỗi 7 ngày" value={formatCount(facts.failed7d)} />
      </div>
      <HistoryCard data={data} />
    </div>
  );
}
