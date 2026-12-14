import { describe, expect, it, vi } from "vitest";
import type { TextProvider } from "@/lib/ai/types";
import { defaultEdl, shotIdOf, type DirectorShot } from "@/lib/crew/edl";
import type { CrewLesson } from "@/db/schema";
import { isAnalysisSettled } from "@/lib/crew/analyst";
import type { CrewRecorder } from "../crew";
import { runAnalyst, type AnalystDeps, type NewLessonInput } from "./analyst-job";
import type { RetentionPoint } from "@/lib/youtube-analytics";

/** Tay cầm `CrewRecorder` giả — ghi lại lượt `start` + outcome đóng lượt (`done`/`skip`/`fail`), không chạm DB. */
function fakeRecorder() {
  const closed: { role: string; outcome: string; summary?: string }[] = [];
  const outputs: Record<string, unknown>[] = [];
  const recorder = {
    start: vi.fn(async (role: string) => ({
      done: vi.fn(async (o: { summary: string; output?: Record<string, unknown> }) => {
        closed.push({ role, outcome: "done", summary: o.summary });
        if (o.output) outputs.push(o.output);
      }),
      returned: vi.fn(async (reason: string) => closed.push({ role, outcome: "returned", summary: reason })),
      fail: vi.fn(async () => closed.push({ role, outcome: "fail" })),
      skip: vi.fn(async (reason: string) => closed.push({ role, outcome: "skip", summary: reason })),
    })),
  } as unknown as CrewRecorder;
  return { recorder, closed, outputs };
}

/** Đường cong giữ chân có đúng 1 cú rơi `dropPct` tại `atRatio`, mượt mọi nơi khác — đủ cho `findDrops` thấy đúng 1 điểm. */
function retentionCurveDroppingAt(atRatio: number, dropPct: number): RetentionPoint[] {
  const points: RetentionPoint[] = [];
  let watch = 1;
  for (let i = 0; i <= 100; i++) {
    const ratio = i / 100;
    if (Math.abs(ratio - atRatio) < 1e-9) watch -= dropPct;
    points.push({ ratio, watch, relative: 1 });
  }
  return points;
}

const SHOT: DirectorShot = { id: shotIdOf(0), start: 0, end: 1000 };

function baseDeps(overrides: Partial<AnalystDeps> = {}): AnalystDeps {
  return {
    channelVideos: vi.fn(async () => []),
    analyzedVideoIds: vi.fn(async () => new Set<number>()),
    filmEditorEdl: vi.fn(async () => null),
    directorShots: vi.fn(async () => null),
    chapterContent: vi.fn(async () => ""),
    retentionCurve: vi.fn(async () => retentionCurveDroppingAt(0.4, 0.2)),
    trialLessons: vi.fn(async () => []),
    activeLessonCount: vi.fn(async () => 0),
    insertLesson: vi.fn(async () => {}),
    updateLessonStatus: vi.fn(async () => {}),
    appendTrialVideo: vi.fn(async () => {}),
    lastEvaluatedDay: vi.fn(async () => null),
    thumbnailReach: vi.fn(async () => null),
    markEvaluatedDay: vi.fn(async () => {}),
    provider: {} as TextProvider,
    recorder: fakeRecorder().recorder,
    ...overrides,
  };
}

const NOW = new Date("2026-12-02T00:00:00Z");
const PUBLISHED_3_DAYS_AGO = new Date(NOW.getTime() - 3 * 24 * 3_600_000);
const PUBLISHED_1_HOUR_AGO = new Date(NOW.getTime() - 3_600_000);

function video(id: number, publishAt: Date) {
  return { id, youtubeVideoId: `yt-${id}`, durationSec: 1000, publishAt };
}

/** Truyện 5 đoạn dài bằng nhau — điểm rơi giữa video (40%) rơi vào đoạn thứ 3. */
const CHAPTER_CONTENT = Array.from({ length: 5 }, (_, i) => `Đoạn số ${i + 1}: ${"lời kể ".repeat(20)}`).join("\n\n");

/** Provider giả ghi lại prompt AI nhận được; `rule` là đề xuất trả về. */
function providerReturning(rule: { role: string; rule: string } | null) {
  const generateJson = vi.fn(async (...args: [{ prompt: string; system: string }]) => ({ insight: "nhận định", rule, calls: args.length }));
  return { generateJson, provider: { name: "fake", generateText: vi.fn(), generateJson } as unknown as TextProvider };
}

describe("runAnalyst — nguồn lời đọc tại điểm rơi", () => {
  it("thiếu EDL nhưng có shot director → prompt chứa lời kể lấy từ shot director", async () => {
    const { recorder, outputs } = fakeRecorder();
    const { generateJson, provider } = providerReturning(null);
    const deps = baseDeps({
      channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]),
      directorShots: vi.fn(async () => ({ shots: [SHOT], narrationByShotId: { [SHOT.id]: "Ông lão mở cửa bước ra" } })),
      provider,
      recorder,
    });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider, recorder, deps });
    vi.useRealTimers();
    expect(generateJson.mock.calls[0][0].prompt).toContain("Ông lão mở cửa bước ra");
    expect(outputs[0]).toMatchObject({ narrationSource: "director" });
  });

  it("đã có lời đọc từ shot director → không truy vấn nội dung chương", async () => {
    const { recorder } = fakeRecorder();
    const { provider } = providerReturning(null);
    const chapterContent = vi.fn(async () => CHAPTER_CONTENT);
    const deps = baseDeps({
      channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]),
      directorShots: vi.fn(async () => ({ shots: [SHOT], narrationByShotId: { [SHOT.id]: "Ông lão mở cửa bước ra" } })),
      chapterContent,
      provider,
      recorder,
    });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider, recorder, deps });
    vi.useRealTimers();
    expect(chapterContent).not.toHaveBeenCalled();
  });

  it("không EDL, không director → lấy đoạn truyện theo tỉ lệ, ghi rõ 'ước lượng theo tỉ lệ' ở prompt và output", async () => {
    const { recorder, outputs } = fakeRecorder();
    const { generateJson, provider } = providerReturning(null);
    const deps = baseDeps({ channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]), chapterContent: vi.fn(async () => CHAPTER_CONTENT), provider, recorder });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider, recorder, deps });
    vi.useRealTimers();
    const prompt = generateJson.mock.calls[0][0].prompt;
    expect(prompt).toContain("[crew.analyst_estimated_narration]");
    expect(prompt).toContain("Đoạn số 3");
    expect(prompt.startsWith("[crew.analyst_prompt] ")).toBe(true);
    expect(prompt).toContain("[crew.analyst_evidence_no_shot]");
    expect(generateJson.mock.calls[0][0].system).toBe("[crew.analyst_system]");
    expect(outputs[0]).toMatchObject({ narrationSource: "estimated" });
  });

  it("video đã đăng không có nguồn lời đọc nào → kết thúc MỘT lần bằng done riêng, đánh dấu để lượt sau không phân tích lại, không gọi AI", async () => {
    const { recorder, closed, outputs } = fakeRecorder();
    const { generateJson, provider } = providerReturning(null);
    const placeholderContent = "(Đã làm ở DB cũ — xem YouTube)";
    const deps = baseDeps({ channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]), chapterContent: vi.fn(async () => placeholderContent), provider, recorder });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toEqual([{ role: "analyst", outcome: "done", summary: expect.stringContaining("Không có nội dung gốc") }]);
    expect(closed[0].summary).not.toContain("chưa đủ bằng chứng");
    expect(outputs[0]).toMatchObject({ youtubeId: "yt-1", channel: "chuyen-doi", narrationSource: null });
    expect(isAnalysisSettled(outputs[0])).toBe(true);
    expect(generateJson).not.toHaveBeenCalled();
  });
});

describe("runAnalyst — summary phân biệt hai lý do không có quy tắc", () => {
  it("điểm rơi dưới ngưỡng → summary nói 'dưới ngưỡng'", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({ channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]), retentionCurve: vi.fn(async () => retentionCurveDroppingAt(0.4, 0.02)), recorder });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, recorder, deps });
    vi.useRealTimers();
    expect(closed[0].summary).toContain("dưới ngưỡng");
  });

  it("điểm rơi đủ ngưỡng nhưng AI không đề xuất → summary nói 'AI không đề xuất', không nói 'dưới ngưỡng'", async () => {
    const { recorder, closed } = fakeRecorder();
    const { provider } = providerReturning(null);
    const deps = baseDeps({ channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]), chapterContent: vi.fn(async () => CHAPTER_CONTENT), provider, recorder });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider, recorder, deps });
    vi.useRealTimers();
    expect(closed[0].summary).toContain("AI không đề xuất");
    expect(closed[0].summary).not.toContain("dưới ngưỡng");
  });
});

describe("runAnalyst", () => {
  it("video đăng chưa tới 48h → không phân tích, không mở lượt crew_jobs", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({ channelVideos: vi.fn(async () => [video(1, PUBLISHED_1_HOUR_AGO)]), recorder });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toHaveLength(0);
  });

  it("video đã phân tích rồi (có crew_jobs role=analyst) → không phân tích lại", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({
      channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]),
      analyzedVideoIds: vi.fn(async () => new Set([1])),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toHaveLength(0);
  });

  it("thiếu quyền YouTube Analytics (retentionCurve null) → bỏ qua video, ghi skip", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({
      channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]),
      retentionCurve: vi.fn(async () => null),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toEqual([{ role: "analyst", outcome: "skip", summary: expect.stringContaining("Thiếu quyền") }]);
    expect(deps.insertLesson).not.toHaveBeenCalled();
  });

  it("báo cáo giữ chân chưa sẵn (rows rỗng, KHÔNG phải thiếu quyền) → skip video này, không done", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({ channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]), retentionCurve: vi.fn(async () => []), recorder });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toEqual([{ role: "analyst", outcome: "skip", summary: expect.stringContaining("chưa sẵn") }]);
  });

  it("mất quyền Analytics giữa lượt (nhiều video due) → dừng ngay, chỉ 1 lượt crew_jobs cho cả kênh (không lặp mỗi video)", async () => {
    const { recorder, closed } = fakeRecorder();
    const deps = baseDeps({
      channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO), video(2, PUBLISHED_3_DAYS_AGO)]),
      retentionCurve: vi.fn(async () => null),
      recorder,
    });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, recorder, deps });
    vi.useRealTimers();
    expect(closed.filter((c) => c.role === "analyst")).toHaveLength(1);
  });

  it("AI lỗi (hết quota/mạng) khi đề xuất quy tắc → skip (thử lại lượt sau), KHÔNG done/insertLesson", async () => {
    const { recorder, closed } = fakeRecorder();
    const generateJson = vi.fn(async () => {
      throw new Error("hết quota");
    });
    const provider = { name: "fake", generateText: vi.fn(), generateJson } as unknown as TextProvider;
    const deps = baseDeps({ channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]), chapterContent: vi.fn(async () => CHAPTER_CONTENT), provider, recorder });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider, recorder, deps });
    vi.useRealTimers();
    expect(closed).toEqual([{ role: "analyst", outcome: "skip", summary: expect.stringContaining("AI đề xuất quy tắc lỗi") }]);
    expect(deps.insertLesson).not.toHaveBeenCalled();
  });

  it("backlog: phân tích cả video quá 30 ngày; tối đa 5 video/lượt (video cũ nhất xử lý trước)", async () => {
    const { recorder, closed } = fakeRecorder();
    const tooOld = video(0, new Date(NOW.getTime() - 40 * 24 * 3_600_000));
    const candidates = Array.from({ length: 6 }, (_, i) => video(i + 1, new Date(NOW.getTime() - (10 - i) * 24 * 3_600_000)));
    const deps = baseDeps({ channelVideos: vi.fn(async () => [tooOld, ...candidates]), recorder });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, recorder, deps });
    vi.useRealTimers();
    expect(deps.retentionCurve).toHaveBeenCalledWith("chuyen-doi", "yt-0");
    expect(closed.filter((c) => c.role === "analyst")).toHaveLength(5);
  });

  it("video có điểm rơi lớn (≥ ngưỡng 1 video) → AI đề xuất quy tắc, lưu crew_lessons trạng thái trial", async () => {
    const { recorder, closed } = fakeRecorder();
    const generateJson = vi.fn(async () => ({ insight: "khán giả rời ở đoạn cao trào", rule: { role: "film-editor", rule: "Giữ cảnh cao trào ngắn hơn 8 giây." } }));
    const provider = { name: "fake", generateText: vi.fn(), generateJson } as unknown as TextProvider;
    const deps = baseDeps({
      channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]),
      filmEditorEdl: vi.fn(async () => defaultEdl([SHOT], "chuyen-doi")),
      directorShots: vi.fn(async () => ({ shots: [SHOT], narrationByShotId: {} })),
      provider,
      recorder,
    });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider, recorder, deps });
    vi.useRealTimers();

    expect(deps.insertLesson).toHaveBeenCalledTimes(1);
    const inserted = (deps.insertLesson as unknown as { mock: { calls: NewLessonInput[][] } }).mock.calls[0][0];
    expect(inserted.role).toBe("film-editor");
    expect(generateJson).toHaveBeenCalledWith(expect.objectContaining({ job: "analyst" }));
    expect(inserted.channel).toBe("chuyen-doi");
    expect(closed).toEqual([{ role: "analyst", outcome: "done", summary: expect.stringContaining("đề xuất quy tắc mới") }]);
  });

  it("vai đề xuất đã có 5 quy tắc active (M=5) → không đề xuất thêm, vẫn ghi done", async () => {
    const generateJson = vi.fn(async () => ({ insight: "x", rule: { role: "film-editor", rule: "quy tắc mới" } }));
    const provider = { name: "fake", generateText: vi.fn(), generateJson } as unknown as TextProvider;
    const deps = baseDeps({ channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]), activeLessonCount: vi.fn(async () => 5), provider });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider, deps });
    vi.useRealTimers();
    expect(deps.insertLesson).not.toHaveBeenCalled();
  });

  it("điểm rơi nhỏ (dưới ngưỡng 1 video) → không đề xuất quy tắc, không gọi AI", async () => {
    const generateJson = vi.fn();
    const provider = { name: "fake", generateText: vi.fn(), generateJson } as unknown as TextProvider;
    const deps = baseDeps({
      channelVideos: vi.fn(async () => [video(1, PUBLISHED_3_DAYS_AGO)]),
      retentionCurve: vi.fn(async () => retentionCurveDroppingAt(0.4, 0.02)),
      provider,
    });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider, deps });
    vi.useRealTimers();
    expect(generateJson).not.toHaveBeenCalled();
    expect(deps.insertLesson).not.toHaveBeenCalled();
  });

  it("video due gắn thêm vào quy tắc trial đang chờ mẫu (ra đời trước video đó, chưa đủ n)", async () => {
    const lesson = { id: 9, role: "film-editor", channel: "chuyen-doi", rule: "r", evidence: {}, status: "trial", createdAt: PUBLISHED_3_DAYS_AGO, trialVideoIds: [], metricBefore: null, metricAfter: null, reason: null } as unknown as CrewLesson;
    const laterVideo = video(2, new Date(PUBLISHED_3_DAYS_AGO.getTime() + 3_600_000));
    const deps = baseDeps({ channelVideos: vi.fn(async () => [laterVideo]), trialLessons: vi.fn(async () => [lesson]) });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, deps });
    vi.useRealTimers();
    expect(deps.appendTrialVideo).toHaveBeenCalledWith(9, 2);
  });

  it("quy tắc trial đủ mẫu (n=3, kênh ra ít), giữ chân sau tăng rõ → chuyển active", async () => {
    // Quy tắc ra đời 20 ngày trước; 2 video "trước" nằm NGOÀI 14 ngày gần nhất (không tính vào `videosLast14Days`
    // → trialSize(3)=3 khớp đúng 3 video trial đã gán), 3 video trial nằm trong 14 ngày gần nhất.
    const createdAt = new Date(NOW.getTime() - 20 * 24 * 3_600_000);
    const before1 = video(1, new Date(createdAt.getTime() - 5 * 24 * 3_600_000));
    const before2 = video(2, new Date(createdAt.getTime() - 3 * 24 * 3_600_000));
    const trial3 = video(3, new Date(NOW.getTime() - 5 * 24 * 3_600_000));
    const trial4 = video(4, new Date(NOW.getTime() - 4 * 24 * 3_600_000));
    const trial5 = video(5, new Date(NOW.getTime() - 3 * 24 * 3_600_000));
    const lesson = {
      id: 9, role: "film-editor", channel: "chuyen-doi", rule: "r", evidence: {}, status: "trial", createdAt, trialVideoIds: [3, 4, 5], metricBefore: null, metricAfter: null, reason: null,
    } as unknown as CrewLesson;

    const retentionByVideo = new Map<string, number>([
      [before1.youtubeVideoId, 0.4], [before2.youtubeVideoId, 0.42],
      [trial3.youtubeVideoId, 0.45], [trial4.youtubeVideoId, 0.46], [trial5.youtubeVideoId, 0.47],
    ]);
    const deps = baseDeps({
      channelVideos: vi.fn(async () => [before1, before2, trial3, trial4, trial5]),
      trialLessons: vi.fn(async () => [lesson]),
      // Đường cong bằng phẳng ở đúng giá trị giữ chân của video đó — không có điểm rơi (findDrops bỏ qua), chỉ dùng để đọc metric 30s.
      retentionCurve: vi.fn(async (_channel, videoId: string) => retentionCurveDroppingAt(0.5, 0).map((p) => ({ ...p, watch: retentionByVideo.get(videoId) ?? p.watch }))),
    });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, deps });
    vi.useRealTimers();

    expect(deps.updateLessonStatus).toHaveBeenCalledWith(9, expect.objectContaining({ status: "active" }));
    // Số đo ghi kèm giữ chân 2 phút (tham khảo) bên cạnh 30s (quyết định) — xem brief fix round 1, mục "minor".
    expect(deps.updateLessonStatus).toHaveBeenCalledWith(
      9,
      expect.objectContaining({ metricBefore: expect.objectContaining({ avgRetention2min: expect.any(Number) }), metricAfter: expect.objectContaining({ avgRetention2min: expect.any(Number) }) }),
    );
  });

  it("đánh giá quy tắc trial tối đa 1 lần/ngày VN/kênh — lần 2 cùng ngày thì bỏ qua", async () => {
    const createdAt = new Date(NOW.getTime() - 20 * 24 * 3_600_000);
    const before1 = video(1, new Date(createdAt.getTime() - 5 * 24 * 3_600_000));
    const before2 = video(2, new Date(createdAt.getTime() - 3 * 24 * 3_600_000));
    const trial3 = video(3, new Date(NOW.getTime() - 5 * 24 * 3_600_000));
    const trial4 = video(4, new Date(NOW.getTime() - 4 * 24 * 3_600_000));
    const trial5 = video(5, new Date(NOW.getTime() - 3 * 24 * 3_600_000));
    const lesson = {
      id: 9, role: "film-editor", channel: "chuyen-doi", rule: "r", evidence: {}, status: "trial", createdAt, trialVideoIds: [3, 4, 5], metricBefore: null, metricAfter: null, reason: null,
    } as unknown as CrewLesson;
    const retentionByVideo = new Map<string, number>([
      [before1.youtubeVideoId, 0.4], [before2.youtubeVideoId, 0.42],
      [trial3.youtubeVideoId, 0.45], [trial4.youtubeVideoId, 0.46], [trial5.youtubeVideoId, 0.47],
    ]);
    let lastDay: string | null = null;
    const deps = baseDeps({
      channelVideos: vi.fn(async () => [before1, before2, trial3, trial4, trial5]),
      trialLessons: vi.fn(async () => [lesson]),
      retentionCurve: vi.fn(async (_channel, videoId: string) => retentionCurveDroppingAt(0.5, 0).map((p) => ({ ...p, watch: retentionByVideo.get(videoId) ?? p.watch }))),
      lastEvaluatedDay: vi.fn(async () => lastDay),
      thumbnailReach: vi.fn(async () => null),
    markEvaluatedDay: vi.fn(async (_channel: string, day: string) => {
        lastDay = day;
      }),
    });
    vi.setSystemTime(NOW);
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, deps });
    await runAnalyst({ channel: "chuyen-doi", provider: deps.provider, deps });
    vi.useRealTimers();

    expect(deps.updateLessonStatus).toHaveBeenCalledTimes(1);
  });
});
