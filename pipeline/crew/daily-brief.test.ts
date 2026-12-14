import { describe, expect, it, vi } from "vitest";
import type { TextProvider } from "@/lib/ai/types";
import type { CrewJob } from "@/db/schema";
import type { CrewRecorder } from "../crew";
import { dailyBrief, type DailyBriefDeps, type LessonsOverview, type PublishedVideoRow } from "./daily-brief";

/** Tay cầm `CrewRecorder` giả — ghi lại outcome đóng lượt, không chạm DB (giống `pipeline/crew/analyst-job.test.ts`). */
function fakeRecorder() {
  const closed: { outcome: string; summary?: string }[] = [];
  const recorder = {
    start: vi.fn(async () => ({
      done: vi.fn(async (o: { summary: string }) => closed.push({ outcome: "done", summary: o.summary })),
      returned: vi.fn(async () => {}),
      fail: vi.fn(async (err: unknown) => closed.push({ outcome: "fail", summary: err instanceof Error ? err.message : String(err) })),
      skip: vi.fn(async (reason: string) => closed.push({ outcome: "skip", summary: reason })),
    })),
  } as unknown as CrewRecorder;
  return { recorder, closed };
}

function fakeProvider(generateText: (...args: unknown[]) => Promise<string>): TextProvider {
  return { name: "fake", generateText: vi.fn(generateText), generateJson: vi.fn() } as unknown as TextProvider;
}

const EMPTY_LESSONS: LessonsOverview = { newRules: [], activeCount: 0, retiredCount: 0 };

function baseDeps(overrides: Partial<DailyBriefDeps> = {}): DailyBriefDeps {
  return {
    recentJobs: vi.fn(async () => []),
    publishedYesterday: vi.fn(async () => []),
    lessonsOverview: vi.fn(async () => EMPTY_LESSONS),
    lastBriefDay: vi.fn(async () => null),
    saveBrief: vi.fn(async () => {}),
    notify: vi.fn(async () => true),
    ...overrides,
  };
}

describe("dailyBrief", () => {
  it("đã có bản tin ngày hôm nay → bỏ qua TRƯỚC khi mở lượt crew_jobs, không gọi AI/Telegram", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({ lastBriefDay: vi.fn(async () => "2026-12-02") });
    vi.setSystemTime(new Date("2026-12-02T03:00:00Z")); // 10h sáng VN cùng ngày
    await dailyBrief({ provider: fakeProvider(async () => "x"), recorder, deps });
    expect(recorder.start).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
    expect(deps.saveBrief).not.toHaveBeenCalled();
    expect(closed).toHaveLength(0);
    vi.useRealTimers();
  });

  it("chưa có bản tin ngày nay → AI viết, gửi Telegram (đã escape HTML) rồi mới lưu app_settings (raw) + đóng lượt crew_jobs done", async () => {
    const { recorder, closed } = fakeRecorder();
    const published: PublishedVideoRow[] = [{ id: 1, title: "Trần & Lê <1789>", channel: "lich-su" }];
    const deps = baseDeps({ lastBriefDay: vi.fn(async () => null), publishedYesterday: vi.fn(async () => published) });
    // AI "viết" bằng cách lặp lại digest đưa vào prompt (đủ để digest chứa tiêu đề video đi tới cuối, không cần giả AI thật).
    const provider = fakeProvider(async (req) => (req as { prompt: string }).prompt);
    await dailyBrief({ provider, recorder, deps });

    expect(provider.generateText).toHaveBeenCalledWith(expect.objectContaining({ job: "producer", system: "[crew.producer_system]" }));
    expect(deps.notify).toHaveBeenCalledTimes(1);
    const sentText = (deps.notify as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    // Telegram (parse_mode HTML) phải nhận bản ĐÃ escape — & < > trong tiêu đề không được là HTML thật.
    expect(sentText).toContain("Trần &amp; Lê &lt;1789&gt;");
    expect(sentText).not.toContain("Trần & Lê <1789>");

    expect(deps.saveBrief).toHaveBeenCalledTimes(1);
    const [day, savedText] = (deps.saveBrief as ReturnType<typeof vi.fn>).mock.calls[0] as [string, string];
    expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // app_settings lưu bản RAW (chưa escape) — Studio đọc lại không cần unescape.
    expect(savedText).toContain("Trần & Lê <1789>");
    expect(closed[0]?.outcome).toBe("done");
  });

  it("Telegram gửi thất bại (notify trả false) → KHÔNG lưu app_settings, lượt crew_jobs đóng fail (thử lại lượt sau)", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({ notify: vi.fn(async () => false) });
    await dailyBrief({ provider: fakeProvider(async () => "x"), recorder, deps });
    expect(deps.saveBrief).not.toHaveBeenCalled();
    expect(closed[0]?.outcome).toBe("fail");
  });

  it("AI lỗi → dùng bản tin số liệu thô (digest), vẫn gửi + lưu (notify thành công), không ném lỗi ra ngoài", async () => {
    const { recorder, closed } = fakeRecorder();
    const published: PublishedVideoRow[] = [{ id: 7, title: "Chương 7", channel: "chuyen-doi" }];
    const deps = baseDeps({ publishedYesterday: vi.fn(async () => published) });
    const provider = fakeProvider(async () => {
      throw new Error("hết quota");
    });
    await dailyBrief({ provider, recorder, deps });

    expect(deps.notify).toHaveBeenCalledTimes(1);
    const text = (deps.notify as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(text).toContain("#7 Chương 7");
    expect(closed[0]?.outcome).toBe("done");
  });

  it("aiQcSkipRate > 0.3 trong crewStats → dòng cảnh báo đứng đầu bản tin", async () => {
    const { recorder } = fakeRecorder();
    const now = new Date("2026-12-02T00:00:00Z");
    vi.setSystemTime(now);
    const jobs: Partial<CrewJob>[] = [
      { id: 1, role: "qc", status: "done", startedAt: new Date(now.getTime() - 3_600_000), finishedAt: new Date(now.getTime() - 3_000_000), score: null, videoId: null },
      { id: 2, role: "qc", status: "done", startedAt: new Date(now.getTime() - 7_200_000), finishedAt: new Date(now.getTime() - 7_000_000), score: null, videoId: null },
    ];
    const deps = baseDeps({ recentJobs: vi.fn(async () => jobs as CrewJob[]) });
    const provider = fakeProvider(async () => {
      throw new Error("AI tắt trong test này — dùng digest");
    });
    await dailyBrief({ provider, recorder, deps });
    const text = (deps.notify as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(text.split("\n")[0]).toContain("⚠️");
    expect(text.split("\n")[0]).toContain("QC AI không soát được 2/2 lượt QC");
    vi.useRealTimers();
  });

  it("DB lỗi khi đọc crew_jobs → không ném ra ngoài, chỉ đóng lượt crew_jobs fail", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({
      recentJobs: vi.fn(async () => {
        throw new Error("DB sập");
      }),
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(dailyBrief({ provider: fakeProvider(async () => "x"), recorder, deps })).resolves.toBeUndefined();
    expect(closed[0]?.outcome).toBe("fail");
    warn.mockRestore();
  });
});
