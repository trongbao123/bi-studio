/** Mô hình lưới Đội AI: dữ liệu sự thật từng vai → thẻ, KPI, danh sách cần xử lý — thuần, không đụng DB. */
import type { CrewJob } from "@/db/schema";
import { RoleStatus } from "./enums/RoleStatus.enum";
import { ScoreState } from "./enums/ScoreState.enum";
import { CREW_ROLE_IDS, roleById, type CrewRoleId, type Department } from "./roster";

export { RoleStatus, ScoreState };

/** Chín vai chính hiển thị thành thẻ, theo thứ tự trên lưới. */
export const MAIN_ROLE_IDS: readonly CrewRoleId[] = ["writer", "story-architect", "critic", "director", "image-artist", "voice", "film-editor", "qc", "seo"];

/** Tên hiển thị của vai chính (vai khác dùng tên trong sổ nhân sự). */
const TEAM_TITLES: Partial<Record<CrewRoleId, string>> = {
  writer: "Biên kịch",
  "story-architect": "Story Architect",
  critic: "Script Doctor",
  director: "Đạo diễn",
  "image-artist": "Họa sĩ vẽ ảnh (web)",
  voice: "Giọng đọc",
  "film-editor": "Dựng phim",
  qc: "QC",
  seo: "SEO",
};

/** Chữ hiện khi vai không có chuỗi AI văn bản. */
const SPECIAL_TOOL_LABEL = "Công cụ chuyên dụng";

/** Chữ hiện khi vai không có nguồn dự phòng. */
const NO_FALLBACK_LABEL = "Không có dự phòng";

/** Ghi chú mặc định cho vai cần xử lý khi không có ghi chú riêng. */
const ATTENTION_NOTES: Partial<Record<RoleStatus, string>> = {
  [RoleStatus.Limited]: "Nguồn AI chính hết lượt, đang dùng dự phòng hoặc chờ.",
  [RoleStatus.Error]: "Lượt gần nhất bị lỗi hoặc bị trả về.",
};

/** Trạng thái lượt gần nhất tính là có vấn đề. */
const PROBLEM_OUTCOMES: readonly CrewJob["status"][] = ["failed", "returned"];

/** Việc một vai đang chạy. */
export type RunningWork = {
  /** Tên chương/video đang làm. */
  title: string | null;
  /** Bước đang làm, một dòng. */
  summary: string | null;
  /** Lúc bắt đầu. */
  startedAt: Date | null;
};

/** Chuỗi AI hiệu lực của vai (việc văn bản chính). */
export type RoleChain = {
  /** Nguồn chính, dạng "Nhà cung cấp · model". */
  primary: string;
  /** Số nguồn dự phòng sau nguồn chính. */
  fallbackCount: number;
};

/** Sự thật đã đo của một vai — đầu vào của `buildTeamView`. */
export type RoleFacts = {
  /** Id vai. */
  id: CrewRoleId;
  /** Vai đang bật (vai bắt buộc luôn bật). */
  enabled: boolean;
  /** Việc đang chạy, null khi rảnh. */
  running: RunningWork | null;
  /** Kết quả lượt hoàn tất gần nhất. */
  lastOutcome: CrewJob["status"] | null;
  /** Ghi chú vấn đề cụ thể (vd mất kết nối), null khi không có. */
  issueNote: string | null;
  /** Nguồn AI chính của vai đang hết lượt. */
  limited: boolean;
  /** Số việc xong 7 ngày. */
  done7d: number;
  /** Số lỗi 7 ngày. */
  failed7d: number;
  /** Điểm TB 7 ngày; null khi vai không chấm. */
  avgScore: number | null;
  /** Ngưỡng đạt theo code; null khi vai không có ngưỡng. */
  threshold: number | null;
  /** Mô tả ngưỡng cho hồ sơ (vd theo kênh). */
  thresholdNote?: string | null;
  /** Chuỗi AI hiệu lực; null khi vai không có chuỗi. */
  chain: RoleChain | null;
};

/** Kết luận điểm so với ngưỡng. */
export type ScoreVerdict = {
  /** Trạng thái so ngưỡng. */
  state: ScoreState;
  /** Chữ hiển thị. */
  label: string;
};

/** Thẻ một vai chính. */
export type TeamCard = {
  /** Id vai. */
  id: CrewRoleId;
  /** Tên hiển thị. */
  title: string;
  /** Phòng ban. */
  department: Department;
  /** Một trong năm trạng thái, quyết định chấm màu và chữ trên thẻ. */
  status: RoleStatus;
  /** Nguồn AI chính. */
  primary: string;
  /** Chữ số nguồn dự phòng. */
  fallbackLabel: string;
  /** Việc đang làm. */
  work: { title: string; detail: string | null; startedAt: Date | null } | null;
  /** Điểm so ngưỡng. */
  verdict: ScoreVerdict;
  /** Điểm TB 7 ngày. */
  avgScore: number | null;
  /** Việc xong 7 ngày. */
  done7d: number;
  /** Lỗi 7 ngày. */
  failed7d: number;
};

/** Chip một vai phụ trợ. */
export type HelperChip = {
  /** Id vai. */
  id: CrewRoleId;
  /** Tên hiển thị. */
  title: string;
  /** Phòng ban. */
  department: Department;
  /** Một trong năm trạng thái, quyết định chấm màu của chip. */
  status: RoleStatus;
};

/** Một vai cần chủ kênh xử lý. */
export type AttentionItem = {
  /** Id vai. */
  id: CrewRoleId;
  /** Tên hiển thị. */
  title: string;
  /** Trạng thái gây chú ý. */
  status: RoleStatus;
  /** Giải thích một dòng. */
  note: string;
};

/** Số vai theo bộ lọc của lưới. */
export type FilterCounts = {
  /** Mọi vai chính. */
  all: number;
  /** Đang làm. */
  working: number;
  /** Cần xử lý (lỗi hoặc hết lượt). */
  attention: number;
  /** Rảnh. */
  idle: number;
};

/** Thẻ KPI đầu trang. */
export type TeamKpi = {
  /** Số vai chính đang làm. */
  working: number;
  /** Tổng vai chính. */
  mainTotal: number;
  /** Việc xong 7 ngày của vai chính. */
  done7d: number;
  /** Điểm TB các vai có chấm; null khi không vai nào có điểm. */
  avgScore: number | null;
  /** Số vai chính cần xử lý. */
  attention: number;
};

/** Toàn bộ dữ liệu trình bày của lưới Đội AI. */
export type TeamView = {
  /** Thẻ vai chính. */
  cards: TeamCard[];
  /** Vai phụ trợ. */
  helpers: HelperChip[];
  /** KPI đầu trang. */
  kpi: TeamKpi;
  /** Vai cần xử lý. */
  attention: AttentionItem[];
  /** Số vai theo bộ lọc. */
  filterCounts: FilterCounts;
};

/**
 * Tên hiển thị của vai trên Đội AI.
 * @param id - id vai
 * @returns tên theo mockup cho vai chính, tên sổ nhân sự cho vai khác
 */
export function teamTitle(id: CrewRoleId): string {
  return TEAM_TITLES[id] ?? roleById(id).title;
}

/**
 * Trạng thái vai: Tắt, rồi Hết lượt, rồi Lỗi, rồi Đang làm, còn lại Rảnh.
 * @param facts - sự thật đã đo của vai
 * @returns trạng thái hiển thị
 */
export function roleStatus(facts: RoleFacts): RoleStatus {
  const problem = facts.lastOutcome !== null && PROBLEM_OUTCOMES.includes(facts.lastOutcome);
  const precedence: [boolean, RoleStatus][] = [
    [!facts.enabled, RoleStatus.Off],
    [facts.limited, RoleStatus.Limited],
    [problem, RoleStatus.Error],
    [facts.running !== null, RoleStatus.Working],
  ];
  const hit = precedence.find(([applies]) => applies);

  return hit ? hit[1] : RoleStatus.Idle;
}

/**
 * So điểm TB với ngưỡng đạt.
 * @param score - điểm TB 7 ngày
 * @param threshold - ngưỡng đạt theo code
 * @returns kết luận; "Không chấm" khi thiếu điểm hoặc ngưỡng
 */
export function scoreVerdict(score: number | null, threshold: number | null): ScoreVerdict {
  if (score === null || threshold === null) return { state: ScoreState.None, label: "Không chấm" };

  return score >= threshold ? { state: ScoreState.Pass, label: "Đạt" } : { state: ScoreState.Below, label: `Dưới ${threshold}` };
}

/**
 * Thẻ một vai chính.
 * @param facts - sự thật đã đo của vai
 * @returns thẻ trình bày
 */
function cardOf(facts: RoleFacts): TeamCard {
  const role = roleById(facts.id);
  const running = facts.running;
  const fallbackLabel = facts.chain && facts.chain.fallbackCount > 0 ? `+${facts.chain.fallbackCount} dự phòng` : NO_FALLBACK_LABEL;
  const work = running ? { title: running.title ?? "Đang chạy", detail: running.summary, startedAt: running.startedAt } : null;
  const verdict = scoreVerdict(facts.avgScore, facts.threshold);
  const card: TeamCard = {
    id: facts.id,
    title: teamTitle(facts.id),
    department: role.department,
    status: roleStatus(facts),
    primary: facts.chain ? facts.chain.primary : SPECIAL_TOOL_LABEL,
    fallbackLabel,
    work,
    verdict,
    avgScore: facts.avgScore,
    done7d: facts.done7d,
    failed7d: facts.failed7d,
  };

  return card;
}

/**
 * Ghi chú cho vai cần xử lý.
 * @param facts - sự thật đã đo của vai
 * @param status - trạng thái đã tính
 * @returns ghi chú riêng nếu có, không thì ghi chú mặc định theo trạng thái
 */
function attentionNote(facts: RoleFacts, status: RoleStatus): string {
  return facts.issueNote ?? ATTENTION_NOTES[status] ?? "";
}

/**
 * Dựng toàn bộ dữ liệu lưới Đội AI.
 * @param facts - sự thật đã đo của mọi vai (thiếu vai nào thì vai đó không hiện)
 * @returns thẻ vai chính, chip vai phụ trợ, KPI, vai cần xử lý và số theo bộ lọc
 */
export function buildTeamView(facts: readonly RoleFacts[]): TeamView {
  const byId = new Map<CrewRoleId, RoleFacts>();
  for (const item of facts) byId.set(item.id, item);

  const mainFacts = MAIN_ROLE_IDS.flatMap((id) => byId.get(id) ?? []);
  const cards = mainFacts.map(cardOf);
  const helperFacts = CREW_ROLE_IDS.filter((id) => !MAIN_ROLE_IDS.includes(id)).flatMap((id) => byId.get(id) ?? []);
  const toChip = (item: RoleFacts): HelperChip => ({ id: item.id, title: teamTitle(item.id), department: roleById(item.id).department, status: roleStatus(item) });
  const helpers = helperFacts.map(toChip);
  const needsAttention = (card: TeamCard) => card.status === RoleStatus.Error || card.status === RoleStatus.Limited;
  const toAttention = (card: TeamCard): AttentionItem => ({ id: card.id, title: card.title, status: card.status, note: attentionNote(byId.get(card.id) as RoleFacts, card.status) });
  const attention = cards.filter(needsAttention).map(toAttention);
  const scores = cards.flatMap((card) => (card.avgScore === null ? [] : [card.avgScore]));
  const avgScore = scores.length === 0 ? null : scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const working = cards.filter((card) => card.status === RoleStatus.Working).length;
  const idle = cards.filter((card) => card.status === RoleStatus.Idle).length;
  const done7d = cards.reduce((sum, card) => sum + card.done7d, 0);

  return {
    cards,
    helpers,
    kpi: { working, mainTotal: cards.length, done7d, avgScore, attention: attention.length },
    attention,
    filterCounts: { all: cards.length, working, attention: attention.length, idle },
  };
}
