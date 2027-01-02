import { describe, expect, it } from "vitest";
import type { CrewJob, CrewJobStatus } from "@/db/schema";
import { latestRunningByRole, parseQcScoreFromError, quotaWarningsOf, sortAwaitingApproval, type VideoWithQc } from "./queries";
import type { CrewRoleId } from "./roster";
import { crewStats } from "./stats";

let nextId = 1;

function job(o: { role: CrewRoleId; status: CrewJobStatus; startedAt?: Date | null }): CrewJob {
  return {
    id: nextId++,
    videoId: null,
    chapterId: null,
    seriesId: null,
    role: o.role,
    status: o.status,
    attempt: 1,
    model: null,
    startedAt: o.startedAt ?? null,
    finishedAt: null,
    summary: null,
    output: null,
    score: null,
    runUrl: null,
  };
}

describe("latestRunningByRole", () => {
  it("gom running theo vai, mỗi vai chỉ giữ 1 lượt", () => {
    const jobs = [job({ role: "writer", status: "running" }), job({ role: "qc", status: "done" }), job({ role: "director", status: "running" })];
    const result = latestRunningByRole(jobs);
    expect(result).toHaveLength(2);
    expect(result.map((j) => j.role).sort()).toEqual(["director", "writer"]);
  });

  it("vai có nhiều lượt running (dữ liệu bất thường) → giữ lượt startedAt mới nhất", () => {
    const older = job({ role: "writer", status: "running", startedAt: new Date("2026-12-01T00:00:00Z") });
    const newer = job({ role: "writer", status: "running", startedAt: new Date("2026-12-02T00:00:00Z") });
    const result = latestRunningByRole([older, newer]);
    expect(result).toEqual([newer]);
  });

  it("không vai nào running → rỗng", () => {
    expect(latestRunningByRole([job({ role: "writer", status: "done" })])).toEqual([]);
  });
});

describe("parseQcScoreFromError", () => {
  it("đọc điểm từ chuỗi qcSummaryText", () => {
    expect(parseQcScoreFromError("QC: approval — điểm 85 — pacing: chậm")).toBe(85);
  });

  it("điểm có phần thập phân (dấu chấm)", () => {
    expect(parseQcScoreFromError("QC: approval — điểm 82.5 — pacing: chậm")).toBe(82.5);
  });

  it("điểm có phần thập phân (dấu phẩy, kiểu số Việt Nam)", () => {
    expect(parseQcScoreFromError("QC: approval — điểm 82,5 — pacing: chậm")).toBe(82.5);
  });

  it("chưa chấm được → null", () => {
    expect(parseQcScoreFromError("QC: held — điểm chưa chấm được — QC máy: mất tiếng")).toBeNull();
  });

  it("chuỗi không đúng khuôn → null", () => {
    expect(parseQcScoreFromError("lỗi khác hoàn toàn")).toBeNull();
  });
});

describe("sortAwaitingApproval", () => {
  const video = (id: number, score: number | null): VideoWithQc => ({ id, assetId: id, thumbnailId: id, title: `#${id}`, channel: "lich-su", error: "", score });

  it("sắp theo điểm tăng dần — điểm thấp (rủi ro hơn) lên đầu", () => {
    const sorted = sortAwaitingApproval([video(1, 88), video(2, 81), video(3, 85)]);
    expect(sorted.map((v) => v.id)).toEqual([2, 3, 1]);
  });

  it("video chưa chấm được (score null) coi như rủi ro nhất — lên đầu", () => {
    const sorted = sortAwaitingApproval([video(1, 85), video(2, null)]);
    expect(sorted.map((v) => v.id)).toEqual([2, 1]);
  });

  it("không sửa mảng gốc", () => {
    const original = [video(1, 88), video(2, 81)];
    sortAwaitingApproval(original);
    expect(original.map((v) => v.id)).toEqual([1, 2]);
  });
});

describe("quotaWarningsOf", () => {
  it("cả 2 số dưới ngưỡng → không cảnh báo", () => {
    const stats = crewStats([]);
    expect(quotaWarningsOf(stats, 0.5)).toEqual([]);
  });

  it("không đọc được số thật Kaggle (null) → không cảnh báo GPU dù rate cao giả định", () => {
    const stats = crewStats([]);
    expect(quotaWarningsOf(stats, null)).toEqual([]);
  });

  it("aiQcSkipRate trên ngưỡng 30% → 1 dòng cảnh báo QC AI", () => {
    const jobs = [job({ role: "qc", status: "done", startedAt: new Date() }), job({ role: "qc", status: "skipped", startedAt: new Date() })];
    const stats = crewStats(jobs);
    const warnings = quotaWarningsOf(stats, null);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("QC AI không soát được 2/2 lượt QC");
  });

  it("Kaggle GPU dùng trên 70% → 1 dòng cảnh báo GPU", () => {
    const stats = crewStats([]);
    const warnings = quotaWarningsOf(stats, 0.71);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("Kaggle GPU");
  });

  it("cả 2 vượt ngưỡng → 2 dòng cảnh báo", () => {
    const jobs = [job({ role: "qc", status: "done", startedAt: new Date() }), job({ role: "qc", status: "skipped", startedAt: new Date() })];
    const stats = crewStats(jobs);
    expect(quotaWarningsOf(stats, 0.71)).toHaveLength(2);
  });
});
