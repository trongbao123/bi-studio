import Link from "next/link";
import { Activity, AlertTriangle, Clapperboard, Clock3, Gauge, Image as ImageIcon, Layers, LayoutGrid, Mic, PenLine, ScanSearch, ShieldCheck, Zap, type LucideIcon } from "lucide-react";
import type { QuotaRow } from "@/lib/ai/quota-rows";
import { SOURCE_LABELS } from "@/lib/ai/constants/trace.constant";
import type { CrewActivity } from "@/lib/crew/queries";
import type { QueueRow } from "@/lib/crew/team-query";
import { roleById, type CrewRoleId, type Department } from "@/lib/crew/roster";
import { ATTEMPT_STATE_LABELS } from "@/lib/studio/task-state";
import { RoleStatus, ScoreState, teamTitle, type AttentionItem, type FilterCounts, type HelperChip, type TeamCard, type TeamKpi } from "@/lib/crew/team-model";
import { TeamFilter } from "./enums/TeamFilter.enum";
import { formatClock, formatCount, formatDurationMs, MISSING } from "./team-format";
import { Card, Kpi, StateBlock, StatusChip } from "./team-parts";


/** Biểu tượng của vai chính. */
const ROLE_ICONS: Partial<Record<CrewRoleId, LucideIcon>> = {
  writer: PenLine,
  "story-architect": LayoutGrid,
  critic: Activity,
  director: Clapperboard,
  "image-artist": ImageIcon,
  voice: Mic,
  "film-editor": Layers,
  qc: ShieldCheck,
  seo: ScanSearch,
};

/** Lớp màu phòng ban cho avatar vai. */
const DEPARTMENT_CLASS: Record<Department, string> = {
  management: "ag-dev",
  development: "ag-dev",
  production: "ag-prod",
  post: "ag-post",
  growth: "ag-grow-d",
  engineering: "ag-grow-d",
};

/** Nhãn bộ lọc. */
const FILTER_LABELS: Record<TeamFilter, string> = {
  [TeamFilter.All]: "Tất cả",
  [TeamFilter.Working]: "Đang làm",
  [TeamFilter.Attention]: "Cần xử lý",
  [TeamFilter.Idle]: "Rảnh",
};

/** Chữ "đã chạy" của việc đang làm. */
const RUNNING_FOR = "đã chạy";

/** Phần trăm đã dùng từ đó thanh hạn mức chuyển màu vàng. */
const QUOTA_WARN_PERCENT = 80;

/** Phần trăm đã dùng coi là hết hạn mức. */
const QUOTA_FULL_PERCENT = 100;

/**
 * Màu thanh hạn mức theo phần trăm đã dùng.
 * @param usedPercent - phần trăm đã dùng
 * @returns lớp màu: đỏ khi hết, vàng khi sắp hết, xanh còn lại
 */
export function quotaTone(usedPercent: number): string {
  if (usedPercent >= QUOTA_FULL_PERCENT) return "ag-bad";

  return usedPercent >= QUOTA_WARN_PERCENT ? "ag-warn" : "ag-ok";
}

/**
 * Bộ lọc đã chọn từ tham số URL.
 * @param value - giá trị thô của `?f=`
 * @returns bộ lọc hợp lệ, mặc định "Tất cả"
 */
export function parseTeamFilter(value: string | string[] | undefined): TeamFilter {
  return Object.values(TeamFilter).find((filter) => filter === value) ?? TeamFilter.All;
}

/**
 * Thẻ có khớp bộ lọc không.
 * @param card - thẻ vai
 * @param filter - bộ lọc đang chọn
 * @returns true khi thẻ hiện
 */
function matchesFilter(card: TeamCard, filter: TeamFilter): boolean {
  if (filter === TeamFilter.All) return true;
  if (filter === TeamFilter.Working) return card.status === RoleStatus.Working;
  if (filter === TeamFilter.Idle) return card.status === RoleStatus.Idle;

  return card.status === RoleStatus.Error || card.status === RoleStatus.Limited;
}

/**
 * Hàng KPI đầu trang. Chỉ hiện số đo được; không có số kỳ trước thì không hiện phần so sánh.
 * @param props - KPI của đội
 * @param props.kpi - số liệu tổng hợp
 * @returns bốn thẻ số liệu
 */
export function TeamKpis({ kpi }: { kpi: TeamKpi }) {
  const score = kpi.avgScore === null ? MISSING : kpi.avgScore.toFixed(1).replace(".", ",");

  return (
    <div className="ag-kpis">
      <Kpi label="Vai đang làm" value={String(kpi.working)} unit={`/ ${kpi.mainTotal}`} />
      <Kpi label="Việc xong 7 ngày" value={formatCount(kpi.done7d)} />
      <Kpi label="Điểm chất lượng TB" value={score} unit={kpi.avgScore === null ? undefined : "/ 100"} note={kpi.avgScore === null ? "Không vai nào có điểm trong 7 ngày" : undefined} />
      <Kpi label="Vai cần xử lý" value={String(kpi.attention)} unit="vai" />
    </div>
  );
}

/**
 * Các chip lọc theo trạng thái, mỗi chip là một liên kết giữ trang tĩnh.
 * @param props - bộ lọc và số vai
 * @param props.filter - bộ lọc đang chọn
 * @param props.counts - số vai theo bộ lọc
 * @returns thanh lọc
 */
export function TeamFilterBar({ filter, counts }: { filter: TeamFilter; counts: FilterCounts }) {
  return (
    <nav aria-label="Lọc vai theo trạng thái" className="ag-fbar">
      <div className="ag-pills">
        {Object.values(TeamFilter).map((value) => (
          <Link key={value} href={value === TeamFilter.All ? "/studio/ai/team" : `/studio/ai/team?f=${value}`} aria-pressed={value === filter}>
            {FILTER_LABELS[value]} <span className="ag-n">{counts[value]}</span>
          </Link>
        ))}
      </div>
      <span className="ag-sp" />
      <span className="ag-t3 ag-mute">Bấm một vai để xem hồ sơ, đổi model, đổi nguồn dự phòng</span>
    </nav>
  );
}

/**
 * Khối việc đang làm hoặc việc cuối của một vai.
 * @param props - thẻ vai và mốc thời gian
 * @param props.card - thẻ vai
 * @param props.now - mốc "bây giờ"
 * @returns khối việc
 */
function WorkBlock({ card, now }: { card: TeamCard; now: Date }) {
  if (!card.work) return <div className="ag-work ag-rest"><p className="ag-t3 ag-mute">Không có việc đang chạy.</p></div>;

  const elapsed = card.work.startedAt ? `${RUNNING_FOR} ${formatDurationMs(now.getTime() - card.work.startedAt.getTime())}` : null;
  const tone = card.status === RoleStatus.Error ? "ag-err" : "";

  return (
    <div className={`ag-work ${tone}`}>
      <p className="ag-wt">{card.work.title}</p>
      {card.work.detail ? <p className="ag-t3 ag-mute ag-clamp2">{card.work.detail}</p> : null}
      {elapsed ? <div className="ag-wm"><span>{elapsed}</span></div> : null}
    </div>
  );
}

/**
 * Thẻ hồ sơ một vai chính.
 * @param props - thẻ vai và mốc thời gian
 * @param props.card - thẻ vai
 * @param props.now - mốc "bây giờ"
 * @returns thẻ vai, bấm vào mở hồ sơ
 */
function RoleCard({ card, now }: { card: TeamCard; now: Date }) {
  const role = roleById(card.id);
  const Icon = ROLE_ICONS[card.id] ?? Zap;
  const failedClass = card.failed7d > 0 ? "ag-badc" : "";
  const scoreClass = card.verdict.state === ScoreState.Below ? "ag-low" : "ag-good";
  const hasScore = card.avgScore !== null && card.verdict.state !== ScoreState.None;

  return (
    <Link href={`/studio/ai/team/${card.id}`} className={`ag-role ${card.status === RoleStatus.Error ? "ag-bad" : ""}`} aria-label={`Hồ sơ ${card.title}`}>
      <div className="ag-top">
        <span className={`ag-rav ${DEPARTMENT_CLASS[role.department]}`}><Icon className="ag-i" aria-hidden="true" /></span>
        <div className="ag-who">
          <p className="ag-b ag-clamp1">{card.title}</p>
          <p className="ag-t3 ag-mute ag-clamp1">{role.title}</p>
        </div>
        <StatusChip status={card.status} />
      </div>
      <div className="ag-models">
        <span className="ag-mchip ag-main"><Zap className="ag-i" aria-hidden="true" /><span className="ag-clamp1">{card.primary}</span></span>
        <span className="ag-mchip">{card.fallbackLabel}</span>
      </div>
      <WorkBlock card={card} now={now} />
      <div className="ag-stats">
        <div><span className="ag-lb">Điểm 7 ngày</span><span className={`ag-vv ${hasScore ? "" : "ag-none"}`}>{hasScore ? <><span className={scoreClass}>{Math.round(card.avgScore ?? 0)}</span><small className={scoreClass}>{card.verdict.label}</small></> : card.verdict.label}</span></div>
        <div><span className="ag-lb">Việc xong</span><span className="ag-vv">{formatCount(card.done7d)}</span></div>
        <div><span className="ag-lb">Lỗi</span><span className={`ag-vv ${failedClass}`}>{formatCount(card.failed7d)}</span></div>
      </div>
    </Link>
  );
}

/**
 * Lưới thẻ vai chính theo bộ lọc.
 * @param props - thẻ, bộ lọc và mốc thời gian
 * @param props.cards - thẻ vai chính
 * @param props.filter - bộ lọc đang chọn
 * @param props.now - mốc "bây giờ"
 * @returns lưới thẻ, hoặc trạng thái rỗng khi bộ lọc không khớp vai nào
 */
export function TeamGrid({ cards, filter, now }: { cards: TeamCard[]; filter: TeamFilter; now: Date }) {
  const visible = cards.filter((card) => matchesFilter(card, filter));
  if (visible.length === 0) return <StateBlock title="Không có vai nào khớp bộ lọc">Chọn &ldquo;Tất cả&rdquo; để xem đủ chín vai chính.</StateBlock>;

  return <div className="ag-roles">{visible.map((card) => <RoleCard key={card.id} card={card} now={now} />)}</div>;
}

/**
 * Danh sách vai phụ trợ dạng chip gọn.
 * @param props - các vai phụ trợ
 * @param props.helpers - chip vai phụ trợ
 * @returns thẻ vai phụ trợ
 */
export function HelperRoles({ helpers }: { helpers: HelperChip[] }) {
  return (
    <Card title="Vai phụ trợ" icon={LayoutGrid} hint={`${helpers.length} vai, phần lớn chạy công cụ trên máy, không gọi model`}>
      <div className="ag-minis">
        {helpers.map((helper) => (
          <Link key={helper.id} href={`/studio/ai/team/${helper.id}`} className="ag-mini">
            <span className={`ag-sdot ${helper.status === RoleStatus.Error || helper.status === RoleStatus.Limited ? "ag-sdot-bad" : ""}`} />
            {helper.title}
          </Link>
        ))}
      </div>
    </Card>
  );
}

/**
 * Khối "Cần xử lý": vai lỗi hoặc hết lượt kèm lời giải thích.
 * @param props - các mục cần xử lý
 * @param props.items - vai cần xử lý
 * @returns thẻ cần xử lý
 */
export function AttentionPanel({ items }: { items: AttentionItem[] }) {
  return (
    <Card title="Cần xử lý" icon={AlertTriangle} hint={`${items.length} việc`}>
      {items.length === 0 ? <StateBlock title="Không có gì cần xử lý">Mọi vai chính đang ổn.</StateBlock> : (
        <ul className="ag-alerts">
          {items.map((item) => (
            <li key={item.id} className="ag-alert">
              <span className={`ag-ai ${item.status === RoleStatus.Error ? "ag-bad" : "ag-warn"}`}><AlertTriangle className="ag-i" aria-hidden="true" /></span>
              <div>
                <p className="ag-b">{item.title}</p>
                <p className="ag-t3 ag-mute">{item.note}</p>
                <Link href={`/studio/ai/team/${item.id}`} className="ag-fix">Mở hồ sơ và kiểm tra</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * Khối hạn mức nguồn: nguồn không đo được hiện "—" kèm lý do.
 * @param props - hàng hạn mức
 * @param props.rows - hạn mức từng nguồn
 * @returns thẻ hạn mức
 */
export function QuotaPanel({ rows }: { rows: QuotaRow[] }) {
  return (
    <Card title="Hạn mức nguồn" icon={Gauge} hint="dùng hôm nay">
      <div className="ag-quota">
        {rows.map((row) => (
          <div key={row.source} className="ag-q">
            <span className="ag-nm">{SOURCE_LABELS[row.source]}</span>
            <b>{row.usedPercent === null ? MISSING : `${row.usedPercent}%`}</b>
            {row.usedPercent === null ? <span className="ag-t3 ag-mute">{row.note}</span> : <div className={`ag-bar ${quotaTone(row.usedPercent)}`}><i style={{ width: `${row.usedPercent}%` }} /></div>}
          </div>
        ))}
        <Link href="/studio/ai/trace" className="ag-fix">Xem chi tiết ở Theo dõi AI</Link>
      </div>
    </Card>
  );
}

/**
 * Khối hàng chờ theo vai và số video chờ duyệt.
 * @param props - hàng chờ
 * @param props.queue - việc đang chờ theo vai
 * @param props.blockedVideos - số video chờ duyệt hoặc giữ lại
 * @returns thẻ hàng chờ
 */
export function QueuePanel({ queue, blockedVideos }: { queue: QueueRow[]; blockedVideos: number }) {
  return (
    <Card title="Hàng chờ" icon={Clock3} hint="việc đang xếp hàng">
      {queue.length === 0 && blockedVideos === 0 ? <StateBlock title="Không có việc chờ">Mọi vai đang xử lý kịp.</StateBlock> : (
        <ul className="ag-feed">
          {queue.map((row) => <li key={row.role}><b>{formatCount(row.queued)}</b><span>{teamTitle(row.role)} đang chờ</span></li>)}
          {blockedVideos > 0 ? <li><b>{formatCount(blockedVideos)}</b><span>Video chờ duyệt hoặc đang giữ lại</span></li> : null}
        </ul>
      )}
    </Card>
  );
}

/**
 * Nhật ký hoạt động gần đây của đội.
 * @param props - các dòng hoạt động
 * @param props.activity - hoạt động gần đây
 * @returns thẻ hoạt động
 */
export function ActivityPanel({ activity }: { activity: CrewActivity[] }) {
  return (
    <Card title="Hoạt động gần đây" icon={Clock3}>
      {activity.length === 0 ? <StateBlock title="Chưa có lượt thực thi">Lượt đầu tiên sẽ hiện ở đây.</StateBlock> : (
        <ul className="ag-feed">
          {activity.map((item) => (
            <li key={item.id}>
              <time dateTime={item.at}>{formatClock(new Date(item.at))}</time>
              <span><Link href={`/studio/ai/team/${item.role}`} className="ag-b">{teamTitle(item.role)}</Link> {ATTEMPT_STATE_LABELS[item.status].toLowerCase()}{item.summary ? ` · ${item.summary}` : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
