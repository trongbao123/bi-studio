import { describe, expect, it } from "vitest";
import { CREW_ROLE_IDS, type CrewRoleId } from "./roster";
import { buildTeamView, MAIN_ROLE_IDS, roleStatus, RoleStatus, scoreVerdict, teamTitle, type RoleFacts } from "./team-model";

const facts = (id: CrewRoleId, over: Partial<RoleFacts> = {}): RoleFacts => ({
  id, enabled: true, running: null, lastOutcome: null, issueNote: null, limited: false, done7d: 0, failed7d: 0, avgScore: null, threshold: null, chain: null, ...over,
});

describe("roleStatus (AC-6)", () => {
  const running = { title: "Ch.12", summary: "Viết hồi 3/4", startedAt: new Date("2026-12-22T01:00:00Z") };
  it("Hết lượt thắng Lỗi thắng Đang làm thắng Rảnh", () => {
    expect(roleStatus(facts("seo", { limited: true, lastOutcome: "failed", running }))).toBe(RoleStatus.Limited);
    expect(roleStatus(facts("seo", { lastOutcome: "failed", running }))).toBe(RoleStatus.Error);
    expect(roleStatus(facts("seo", { lastOutcome: "returned" }))).toBe(RoleStatus.Error);
    expect(roleStatus(facts("seo", { running, lastOutcome: "done" }))).toBe(RoleStatus.Working);
    expect(roleStatus(facts("seo", { lastOutcome: "done" }))).toBe(RoleStatus.Idle);
  });
  it("vai tuỳ chọn đang tắt là Off", () => {
    expect(roleStatus(facts("video-artist", { enabled: false }))).toBe(RoleStatus.Off);
  });
});

describe("scoreVerdict (ngưỡng đúng code)", () => {
  it("đạt khi >= ngưỡng, dưới ngưỡng ghi rõ ngưỡng, không ngưỡng hoặc không có điểm thì 'Không chấm'", () => {
    expect(scoreVerdict(83, 80)).toEqual({ state: "pass", label: "Đạt" });
    expect(scoreVerdict(88, 90)).toEqual({ state: "below", label: "Dưới 90" });
    expect(scoreVerdict(71, null)).toEqual({ state: "none", label: "Không chấm" });
    expect(scoreVerdict(null, 80)).toEqual({ state: "none", label: "Không chấm" });
  });
});

describe("buildTeamView (AC-6)", () => {
  const all = CREW_ROLE_IDS.map((id) => facts(id));

  it("9 vai chính theo thứ tự cố định, 20 vai phụ trợ", () => {
    const view = buildTeamView(all);
    expect(MAIN_ROLE_IDS).toHaveLength(9);
    expect(view.cards.map((card) => card.id)).toEqual(MAIN_ROLE_IDS);
    expect(view.helpers).toHaveLength(CREW_ROLE_IDS.length - 9);
    expect(view.helpers.some((helper) => MAIN_ROLE_IDS.includes(helper.id))).toBe(false);
  });

  it("tên hiển thị của vai chính theo mockup, vai khác giữ tên sổ nhân sự", () => {
    expect(teamTitle("critic")).toBe("Script Doctor");
    expect(teamTitle("writer")).toBe("Biên kịch");
    expect(teamTitle("producer")).toBe("Executive Producer");
  });

  it("KPI: vai đang làm, việc xong 7 ngày, điểm TB chỉ tính vai có điểm, vai cần xử lý", () => {
    const view = buildTeamView([
      ...all.filter((f) => !["writer", "qc", "seo", "voice"].includes(f.id)),
      facts("writer", { running: { title: "Ch.1", summary: null, startedAt: null }, done7d: 9, avgScore: 83, threshold: 80 }),
      facts("qc", { done7d: 3, avgScore: 88, threshold: 90 }),
      facts("seo", { limited: true, done7d: 5 }),
      facts("voice", { lastOutcome: "failed", failed7d: 2, issueNote: "Giọng đọc lỗi" }),
    ]);
    expect(view.kpi).toMatchObject({ working: 1, mainTotal: 9, done7d: 17, avgScore: 85.5, attention: 2 });
    expect(view.attention.map((item) => item.id).sort()).toEqual(["seo", "voice"]);
    expect(view.attention.find((item) => item.id === "voice")?.note).toBe("Giọng đọc lỗi");
  });

  it("không vai nào có điểm thì avgScore là null (hiện —)", () => {
    expect(buildTeamView(all).kpi.avgScore).toBeNull();
  });

  it("thẻ có chuỗi AI chính + số dự phòng, việc đang làm và điểm so ngưỡng", () => {
    const view = buildTeamView([
      ...all.filter((f) => f.id !== "writer"),
      facts("writer", { chain: { primary: "Antigravity · gemini-helium-high", fallbackCount: 3 }, running: { title: "Ch.12", summary: "Viết hồi 3/4", startedAt: null }, avgScore: 83, threshold: 80, done7d: 9, failed7d: 1 }),
    ]);
    const card = view.cards.find((item) => item.id === "writer");
    expect(card).toMatchObject({ status: RoleStatus.Working, primary: "Antigravity · gemini-helium-high", fallbackLabel: "+3 dự phòng", work: { title: "Ch.12", detail: "Viết hồi 3/4" }, verdict: { state: "pass" }, done7d: 9, failed7d: 1 });
    expect(view.cards.find((item) => item.id === "voice")).toMatchObject({ fallbackLabel: "Không có dự phòng", work: null });
  });

  it("đếm bộ lọc: tất cả / đang làm / cần xử lý / rảnh", () => {
    const view = buildTeamView([...all.filter((f) => f.id !== "seo" && f.id !== "writer"), facts("seo", { limited: true }), facts("writer", { running: { title: null, summary: null, startedAt: null } })]);
    expect(view.filterCounts).toEqual({ all: 9, working: 1, attention: 1, idle: 7 });
  });
});
