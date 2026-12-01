import { afterEach, describe, expect, it, vi } from "vitest";
import type { CrewJob, CrewJobStatus } from "@/db/schema";
import { crewStats } from "./stats";
import type { CrewRoleId } from "./roster";

const NOW = new Date("2026-12-02T00:00:00Z");
const HOUR_MS = 3_600_000;

let nextId = 1;

/** Lượt `crew_jobs` mẫu — `startedAt`/`finishedAt` tính NGƯỢC từ `NOW` (giờ) để test không phụ thuộc giờ chạy thật. */
function job(o: {
  role: CrewRoleId;
  status: CrewJobStatus;
  startedHoursAgo?: number;
  durationMinutes?: number;
  score?: number | null;
  videoId?: number;
}): CrewJob {
  const startedAt = o.startedHoursAgo === undefined ? null : new Date(NOW.getTime() - o.startedHoursAgo * HOUR_MS);
  const finishedAt = startedAt && o.durationMinutes !== undefined ? new Date(startedAt.getTime() + o.durationMinutes * 60_000) : null;
  return {
    id: nextId++,
    videoId: o.videoId ?? null,
    chapterId: null,
    seriesId: null,
    role: o.role,
    status: o.status,
    attempt: 1,
    model: null,
    startedAt,
    finishedAt,
    summary: null,
    output: null,
    score: o.score ?? null,
    runUrl: null,
  };
}

describe("crewStats", () => {
  afterEach(() => vi.useRealTimers());

  it("returnRate = returned/(done+returned), bỏ qua lượt running (chưa xong)", () => {
    vi.setSystemTime(NOW);
    const jobs = [
      job({ role: "writer", status: "done", startedHoursAgo: 2, durationMinutes: 10 }),
      job({ role: "writer", status: "done", startedHoursAgo: 3, durationMinutes: 10 }),
      job({ role: "writer", status: "returned", startedHoursAgo: 4, durationMinutes: 5 }),
      job({ role: "writer", status: "running", startedHoursAgo: 1 }),
    ];
    const result = crewStats(jobs);
    expect(result.byRole.writer.jobs).toBe(4);
    expect(result.byRole.writer.returnRate).toBeCloseTo(1 / 3, 6);
  });

  it("không có lượt done/returned nào → returnRate 0 (không chia 0)", () => {
    vi.setSystemTime(NOW);
    const result = crewStats([job({ role: "writer", status: "running", startedHoursAgo: 1 })]);
    expect(result.byRole.writer.returnRate).toBe(0);
  });

  it("avgScore trung bình các lượt có điểm, null khi không lượt nào có điểm", () => {
    vi.setSystemTime(NOW);
    const jobs = [
      job({ role: "qc", status: "done", startedHoursAgo: 2, durationMinutes: 5, score: 90 }),
      job({ role: "qc", status: "done", startedHoursAgo: 3, durationMinutes: 5, score: 80 }),
    ];
    expect(crewStats(jobs).byRole.qc.avgScore).toBeCloseTo(85, 6);
    expect(crewStats([job({ role: "writer", status: "done", startedHoursAgo: 1, durationMinutes: 5 })]).byRole.writer.avgScore).toBeNull();
  });

  it("bottleneck = vai có tổng phút lớn nhất (không phải trung bình)", () => {
    vi.setSystemTime(NOW);
    const jobs = [
      // writer: 1 lượt 100 phút = tổng 100.
      job({ role: "writer", status: "done", startedHoursAgo: 5, durationMinutes: 100 }),
      // qc: 4 lượt 30 phút = tổng 120, trung bình thấp hơn writer nhưng tổng cao hơn.
      job({ role: "qc", status: "done", startedHoursAgo: 1, durationMinutes: 30 }),
      job({ role: "qc", status: "done", startedHoursAgo: 2, durationMinutes: 30 }),
      job({ role: "qc", status: "done", startedHoursAgo: 3, durationMinutes: 30 }),
      job({ role: "qc", status: "done", startedHoursAgo: 4, durationMinutes: 30 }),
    ];
    expect(crewStats(jobs).bottleneck).toBe("qc");
  });

  it("hoà tổng phút → vai returnRate cao hơn thắng", () => {
    vi.setSystemTime(NOW);
    const jobs = [
      job({ role: "writer", status: "done", startedHoursAgo: 2, durationMinutes: 60 }),
      job({ role: "qc", status: "done", startedHoursAgo: 3, durationMinutes: 60 }),
      job({ role: "qc", status: "returned", startedHoursAgo: 4, durationMinutes: 0 }),
    ];
    const result = crewStats(jobs);
    expect(result.byRole.writer.returnRate).toBe(0);
    expect(result.byRole.qc.returnRate).toBe(0.5);
    expect(result.bottleneck).toBe("qc");
  });

  it("không lượt việc nào trong khoảng ngày → bottleneck null", () => {
    vi.setSystemTime(NOW);
    expect(crewStats([]).bottleneck).toBeNull();
  });

  it("aiQcSkipRate: lượt qc done score null (toàn bộ cửa sổ bị skip) tính là skip, done có điểm thì không, failed (hạ tầng sập) bị loại hẳn", () => {
    vi.setSystemTime(NOW);
    const jobs = [
      job({ role: "qc", status: "done", startedHoursAgo: 1, durationMinutes: 5, score: 92 }),
      job({ role: "qc", status: "done", startedHoursAgo: 2, durationMinutes: 5, score: null }),
      job({ role: "qc", status: "failed", startedHoursAgo: 3, durationMinutes: 1 }),
      job({ role: "qc", status: "running", startedHoursAgo: 0.5 }),
    ];
    // Mẫu số chỉ 2 (done score92 + done scoreNull) — failed (hạ tầng sập, không nói lên AI có soát hay không)
    // và running (chưa xong) đều bị loại khỏi cả tử số và mẫu số. 1/2 lượt hợp lệ là skip.
    expect(crewStats(jobs).aiQcSkipRate).toBeCloseTo(1 / 2, 6);
  });

  it("aiQcSkipRate: status skipped luôn tính là skip", () => {
    vi.setSystemTime(NOW);
    const jobs = [job({ role: "qc", status: "skipped", startedHoursAgo: 1 }), job({ role: "qc", status: "done", startedHoursAgo: 2, durationMinutes: 5, score: 92 })];
    expect(crewStats(jobs).aiQcSkipRate).toBeCloseTo(1 / 2, 6);
  });

  it("không có lượt qc nào → aiQcSkipRate 0", () => {
    vi.setSystemTime(NOW);
    expect(crewStats([job({ role: "writer", status: "done", startedHoursAgo: 1, durationMinutes: 5 })]).aiQcSkipRate).toBe(0);
  });

  it("leadTimeHours: trung bình (channel-manager đăng xong − lượt việc đầu tiên) qua các video có đủ 2 mốc", () => {
    vi.setSystemTime(NOW);
    const jobs = [
      job({ role: "writer", status: "done", startedHoursAgo: 10, durationMinutes: 30, videoId: 1 }),
      // startedAt 1h trước, dựng 60 phút → finishedAt đúng lúc NOW: lead time = 10h (lượt việc đầu tiên) − 0h (đăng xong).
      job({ role: "channel-manager", status: "done", startedHoursAgo: 1, durationMinutes: 60, videoId: 1 }),
      // video 2 chưa đăng (không có lượt channel-manager done) → không tính vào trung bình.
      job({ role: "writer", status: "done", startedHoursAgo: 8, durationMinutes: 30, videoId: 2 }),
    ];
    expect(crewStats(jobs).leadTimeHours).toBeCloseTo(10, 6);
  });

  it("không video nào đủ 2 mốc → leadTimeHours null", () => {
    vi.setSystemTime(NOW);
    expect(crewStats([job({ role: "writer", status: "done", startedHoursAgo: 1, durationMinutes: 5, videoId: 1 })]).leadTimeHours).toBeNull();
  });

  it("leadTimeHours: lượt việc đầu tiên của video NGOÀI cửa sổ `days` vẫn tính đủ (chỉ `channel-manager` đăng xong mới cần nằm trong cửa sổ)", () => {
    vi.setSystemTime(NOW);
    const jobs = [
      // Video sản xuất 10 ngày trước (ngoài cửa sổ days=7) nhưng vừa đăng hôm nay.
      job({ role: "writer", status: "done", startedHoursAgo: 10 * 24, durationMinutes: 30, videoId: 1 }),
      job({ role: "channel-manager", status: "done", startedHoursAgo: 1, durationMinutes: 60, videoId: 1 }),
    ];
    const result = crewStats(jobs, 7);
    // byRole không thấy lượt writer (ngoài cửa sổ) nhưng leadTimeHours vẫn tính đủ 10*24h, không bị cắt cụt về 7 ngày.
    expect(result.byRole.writer.jobs).toBe(0);
    expect(result.leadTimeHours).toBeCloseTo(10 * 24, 6);
  });

  it("days giới hạn khoảng ngày: lượt ngoài khoảng (vd 10 ngày trước, days=7) không tính", () => {
    vi.setSystemTime(NOW);
    const jobs = [
      job({ role: "writer", status: "done", startedHoursAgo: 10 * 24, durationMinutes: 10 }),
      job({ role: "writer", status: "done", startedHoursAgo: 1, durationMinutes: 10 }),
    ];
    const result = crewStats(jobs, 7);
    expect(result.byRole.writer.jobs).toBe(1);
  });
});
