import Link from "next/link";
import { Activity, AlertTriangle, Layers } from "lucide-react";
import { CAUSE_LABELS, FILTER_ALL, RANGE_LABELS, SOURCE_LABELS, SOURCE_NOTES } from "@/lib/ai/constants/trace.constant";
import type { AiErrorCause } from "@/lib/ai/enums/AiErrorCause.enum";
import { AiSourceId } from "@/lib/ai/enums/AiSourceId.enum";
import { TraceRange } from "@/lib/ai/enums/TraceRange.enum";
import { FilterKey, filterHrefs, traceHref } from "@/lib/ai/trace-links";
import type { TraceParams } from "@/lib/ai/trace-params";
import { percentChange, type TraceView } from "@/lib/ai/trace-view";
import { quotaTone } from "./team-board";
import { MISSING, formatCount, formatDateTime, formatDurationMs, formatPercent, formatTokenCount, formatUsd } from "./team-format";
import { TraceChart } from "./trace-chart";
import { TraceFilters } from "./trace-filters";
import { Card, Kpi, StateBlock, Unmeasured } from "./team-parts";

/** Nguồn hiển thị thành thẻ riêng (hai nguồn còn lại chỉ hiện khi có lượt gọi). */
const CARD_SOURCES: readonly AiSourceId[] = [AiSourceId.GeminiWeb, AiSourceId.ChatGptWeb, AiSourceId.Codex, AiSourceId.Claude, AiSourceId.Antigravity, AiSourceId.Gpu];

/** Nguồn trả token cho trang (CLI có báo cáo mức dùng). */
const TOKEN_SOURCES: readonly AiSourceId[] = [AiSourceId.Codex, AiSourceId.Claude];

/** Nguyên nhân dùng làm tab lọc bảng lỗi. */
const CAUSE_TABS: readonly AiErrorCause[] = Object.keys(CAUSE_LABELS) as AiErrorCause[];

/** Phần trăm đầy của một hạn mức. */
const FULL_PERCENT = 100;

/** Giá trị tham số lọc nguyên nhân khi chọn "Tất cả". */
const ALL_CAUSES = FILTER_ALL;

/**
 * Thanh chọn cửa sổ thời gian và hai ô chọn Vai/Nguồn.
 * @param props - bộ lọc hiện tại và dữ liệu tuỳ chọn
 * @param props.params - bộ lọc đã kiểm
 * @param props.view - dữ liệu trang
 * @returns thanh lọc
 */
export function TraceToolbar({ params, view }: { params: TraceParams; view: TraceView }) {
  const roleValues = view.roleOptions.map((option) => option.value);
  const sourceValues = view.sourceOptions.map((option) => option.value);
  const roleHrefs = filterHrefs(params, FilterKey.Role, roleValues);
  const sourceHrefs = filterHrefs(params, FilterKey.Source, sourceValues);

  return (
    <div className="ag-fbar">
      <nav aria-label="Khoảng thời gian" className="ag-seg">
        {Object.values(TraceRange).map((range) => (
          <Link key={range} href={traceHref(params, { range })} aria-pressed={range === params.range}>{RANGE_LABELS[range]}</Link>
        ))}
      </nav>
      <TraceFilters roleOptions={view.roleOptions} sourceOptions={view.sourceOptions} role={params.role ?? FILTER_ALL} source={params.source ?? FILTER_ALL} roleHrefs={roleHrefs} sourceHrefs={sourceHrefs} />
      <span className="ag-sp" />
      <span className="ag-t3 ag-mute">{RANGE_LABELS[params.range]} qua · giờ Việt Nam</span>
    </div>
  );
}

/**
 * Sáu thẻ số liệu tổng quan; token và chi phí chỉ gồm nguồn có trả số, có chú thích.
 * @param props - dữ liệu trang
 * @param props.view - dữ liệu trang
 * @returns hàng KPI
 */
export function TraceKpis({ view }: { view: TraceView }) {
  const { totals, previousTotals, usage, logOk } = view;
  const prior = previousTotals;
  const errorRate = totals.calls === 0 ? null : totals.failed / totals.calls;
  const tokenTotal = usage === null ? null : (usage.tokensIn ?? 0) + (usage.tokensOut ?? 0) || null;
  const usageNote = usage === null ? <Unmeasured reason="chỉ có số theo ngày, không có theo 24 giờ" /> : null;
  const tokenNote = usage?.tokensIn == null ? usageNote ?? <Unmeasured reason="chưa nguồn nào trả token" /> : <span>Vào {formatTokenCount(usage.tokensIn)} · Ra {formatTokenCount(usage.tokensOut)}<br />Chỉ Codex và Claude trả token; nguồn khác không đo được.</span>;
  const calls = logOk ? formatCount(totals.calls) : MISSING;
  const logNote = logOk ? undefined : <Unmeasured reason="chưa đọc được nhật ký" />;

  return (
    <div className="ag-kpis ag-six">
      <Kpi label="Lượt gọi" value={calls} change={logOk ? percentChange(totals.calls, prior?.calls ?? null) : null} compareLabel="so với kỳ trước" note={logNote} />
      <Kpi label="Độ trễ TB" value={formatDurationMs(totals.avgMs)} change={percentChange(totals.avgMs, prior?.avgMs ?? null)} goodWhenDown compareLabel="so với kỳ trước" note={`P95: ${formatDurationMs(totals.p95Ms)}`} />
      <Kpi label="Thành công" value={formatPercent(totals.okRate)} note={logOk ? `${formatCount(totals.calls - totals.failed)} / ${formatCount(totals.calls)} lượt` : logNote} />
      <Kpi label="Chi phí quy đổi" value={formatUsd(usage?.costUsd ?? null)} note={usageNote ?? "Chỉ Claude CLI trả giá; nguồn còn lại là gói cố định."} />
      <Kpi label="Token" value={formatTokenCount(tokenTotal)} note={tokenNote} />
      <Kpi label="Tỉ lệ lỗi" value={formatPercent(errorRate)} note={logOk ? `${formatCount(totals.failed)} lỗi, ${formatCount(totals.quota)} do hết lượt` : logNote} />
    </div>
  );
}

/**
 * Thẻ hiệu suất từng nguồn: lượt, độ trễ, thành công, token, tỉ trọng và hạn mức còn lại.
 * @param props - dữ liệu trang và nguồn được chọn
 * @param props.view - dữ liệu trang
 * @param props.params - bộ lọc đã kiểm
 * @returns lưới thẻ nguồn
 */
export function SourceCards({ view, params }: { view: TraceView; params: TraceParams }) {
  const visible = view.sources.filter((stat) => CARD_SOURCES.includes(stat.id) || stat.calls > 0);

  return (
    <div className="ag-srcs">
      {visible.map((stat) => {
        const quota = view.quotas.find((row) => row.source === stat.id);
        const pressed = params.source === stat.id;
        const nextSource = pressed ? FILTER_ALL : stat.id;
        const counted = view.logOk && stat.logged;
        const unmeasuredReason = view.logOk ? "nguồn này chưa ghi nhật ký lượt gọi" : "chưa đọc được nhật ký";
        const used = quota?.usedPercent ?? null;
        const remaining = used === null ? null : FULL_PERCENT - used;
        const tone = used === null ? "" : quotaTone(used);

        return (
          <Link key={stat.id} href={traceHref(params, { fsrc: nextSource })} aria-pressed={pressed} className={`ag-src ag-s-${stat.id}`}>
            <div className="ag-h"><span className="ag-nm"><i className="ag-sdot ag-sc" />{SOURCE_LABELS[stat.id]} <small>{SOURCE_NOTES[stat.id]}</small></span></div>
            <div className="ag-rows">
              <div className="ag-r"><span>Lượt gọi</span><b>{counted ? formatCount(stat.calls) : <Unmeasured reason={unmeasuredReason} />}</b></div>
              <div className="ag-r"><span>Độ trễ TB</span><b>{counted ? formatDurationMs(stat.avgMs) : MISSING}</b></div>
              <div className="ag-r"><span>Thành công</span><b>{counted ? formatPercent(stat.okRate) : MISSING}</b></div>
              <div className="ag-r"><span>Token</span><b>{TOKEN_SOURCES.includes(stat.id) ? "theo bảng KPI" : <Unmeasured reason="nguồn này chưa trả token" />}</b></div>
            </div>
            <div className="ag-share">
              <div className="ag-r"><span>Tỉ trọng lượt gọi</span><b>{counted ? formatPercent(stat.share) : MISSING}</b></div>
              <div className="ag-shbar"><i style={{ width: `${Math.round(stat.share * 100)}%` }} /></div>
              <div className="ag-r"><span>Hạn mức còn lại</span><b>{remaining === null ? MISSING : `${remaining}%`}</b></div>
              {remaining === null ? <span className="ag-t3 ag-mute">{quota?.note}</span> : <div className={`ag-bar ${tone}`}><i style={{ width: `${remaining}%` }} /></div>}
              {remaining === null ? null : <span className="ag-t3 ag-mute">{quota?.note}</span>}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

/**
 * Biểu đồ lượt gọi theo thời gian và danh sách lượt gọi theo vai.
 * @param props - dữ liệu trang và bộ lọc
 * @param props.view - dữ liệu trang
 * @param props.params - bộ lọc đã kiểm
 * @returns hai thẻ biểu đồ
 */
export function TraceCharts({ view, params }: { view: TraceView; params: TraceParams }) {
  const peak = Math.max(1, ...view.roleCalls.map((row) => row.calls));
  const widthOf = (calls: number) => {
    const share = calls / peak;

    return Math.round(share * FULL_PERCENT);
  };

  return (
    <div className="ag-two">
      <Card title="Lượt gọi theo thời gian" icon={Activity} hint={`${RANGE_LABELS[params.range]} qua`}>
        <TraceChart buckets={view.buckets} />
      </Card>
      <Card title="Lượt gọi theo vai" icon={Layers}>
        {view.roleCalls.length === 0 ? <StateBlock title="Chưa có lượt gọi">Số liệu hiện sau lần chạy kế tiếp.</StateBlock> : (
          <div className="ag-blist">
            {view.roleCalls.map((row) => (
              <Link key={row.id} href={`/studio/ai/team/${row.id}`} className="ag-bl">
                <span className="ag-nm">{row.title}</span><b className="ag-num">{formatCount(row.calls)}</b>
                <div className="ag-shbar"><i style={{ width: `${widthOf(row.calls)}%` }} /></div>
              </Link>
            ))}
          </div>
        )}
        <p className="ag-t3 ag-mute ag-pad">Giọng đọc và QC chạy trên máy nhà: có ghi lượt nhưng không dùng model AI, nên không có token.</p>
      </Card>
    </div>
  );
}

/**
 * Bảng lỗi gần đây có tab lọc theo nguyên nhân.
 * @param props - dữ liệu trang và bộ lọc
 * @param props.view - dữ liệu trang
 * @param props.params - bộ lọc đã kiểm
 * @param props.logOk - đọc được nhật ký lượt gọi
 * @returns thẻ bảng lỗi
 */
export function ErrorTable({ view, params, logOk }: { view: TraceView; params: TraceParams; logOk: boolean }) {
  const { rows, counts } = view.errors;

  return (
    <Card title="Lỗi gần đây" icon={AlertTriangle} hint={`${formatCount(counts.all)} lỗi, hiện ${rows.length} mới nhất`}>
      <nav aria-label="Lọc lỗi theo nguyên nhân" className="ag-pad">
        <div className="ag-pills">
          <Link href={traceHref(params, { cause: ALL_CAUSES })} aria-pressed={params.cause === null}>Tất cả <span className="ag-n">{counts.all}</span></Link>
          {CAUSE_TABS.map((cause) => <Link key={cause} href={traceHref(params, { cause })} aria-pressed={params.cause === cause}>{CAUSE_LABELS[cause]} <span className="ag-n">{counts[cause]}</span></Link>)}
        </div>
      </nav>
      <ErrorRows rows={rows} logOk={logOk} />
    </Card>
  );
}

/**
 * Bảng lỗi: báo không đọc được, rỗng hoặc các dòng lỗi.
 * @param props - dòng lỗi và trạng thái đọc nhật ký
 * @param props.rows - dòng lỗi mới nhất
 * @param props.logOk - đọc được nhật ký lượt gọi
 * @returns nội dung bảng lỗi
 */
function ErrorRows({ rows, logOk }: { rows: TraceView["errors"]["rows"]; logOk: boolean }) {
  if (!logOk) return <StateBlock title="Chưa đọc được nhật ký lượt gọi" alert>Kiểm tra kết nối cơ sở dữ liệu. Các thẻ phía trên có thể trống vì lý do này.</StateBlock>;
  if (rows.length === 0) return <StateBlock title="Không có lỗi trong khoảng này">Nhật ký lượt gọi chỉ có dữ liệu từ khi bật theo dõi.</StateBlock>;

  return (
        <table className="ag-tbl ag-stack">
          <thead><tr><th>Lúc</th><th>Vai</th><th className="ag-hide-s">Nguồn</th><th>Nguyên nhân</th><th>Thông điệp lỗi</th><th className="ag-num ag-hide-m">Chờ</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.at.toISOString()}-${row.roleTitle}-${row.model}`}>
                <td className="ag-t3">{formatDateTime(row.at)}</td>
                <td className="ag-b">{row.roleTitle}</td>
                <td className="ag-hide-s"><span className={`ag-nm ag-s-${row.source}`}><i className="ag-sdot ag-sc" /> {SOURCE_LABELS[row.source]}</span></td>
                <td>{row.cause ? <span className="ag-chip"><i />{CAUSE_LABELS[row.cause]}</span> : MISSING}</td>
                <td className="ag-wrapc">{row.message}</td>
                <td className="ag-num ag-hide-m">{formatDurationMs(row.durationMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
  );
}
