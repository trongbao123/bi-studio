import { filmEditorColdOpenPrompt, filmEditorPatchPrompt, filmEditorWindowPrompt } from "@/lib/crew/prompts/film-editor";
import type { ChannelId } from "@/lib/crew/channel-style";
import { shotIdOf, type DirectorShot } from "@/lib/crew/edl";
import { withCrewLessons } from "@/lib/crew/lessons";
import type { QcIssue } from "@/lib/crew/qc-types";
import type { CrewRecorder } from "../../pipeline/crew";
import { runAnalyst, type AnalystDeps } from "../../pipeline/crew/analyst-job";
import { dailyBrief } from "../../pipeline/crew/daily-brief";
import { proposeTopics } from "../../pipeline/crew/research-job";
import { runRetentionEditor } from "../../pipeline/crew/retention-editor";
import type { Cue } from "../../pipeline/text";
import { textProvider } from "@/lib/ai";
import { defaultEdl } from "@/lib/crew/edl";
import { joinGolden, type GoldenCase } from "./golden-case";

/** Kênh lịch sử. */
const CHANNEL_HISTORY = "lich-su" as ChannelId; // clean-scan-allow: id kênh là kiểu union ngoài phạm vi slice, chỉ gán một lần

/** Kênh chuyện đời. */
const CHANNEL_LIFE = "chuyen-doi" as ChannelId; // clean-scan-allow: id kênh là kiểu union ngoài phạm vi slice, chỉ gán một lần

/** Hai kênh có luật dựng khác nhau. */
const CHANNELS: ChannelId[] = [CHANNEL_HISTORY, CHANNEL_LIFE];

/** Số giây tối đa của shot phủ cả video trong ca Analyst. */
const ANALYST_VIDEO_SECONDS = 1000;

/** Tỉ lệ thời điểm giữ chân rơi trong video giả. */
const DROP_AT_RATIO = 0.4;

/** Mức giữ chân mất đi tại điểm rơi. */
const DROP_AMOUNT = 0.2;

/** Số đoạn của truyện giả. */
const CHAPTER_PARAGRAPHS = 5;

/** Số lần lặp cụm "lời kể" trong mỗi đoạn truyện giả. */
const PARAGRAPH_REPEATS = 20;

/** Số đo CTR ảnh thu nhỏ giả. */
const REACH = { impressions: 12345, ctrFraction: 0.0456, firstDay: "2026-11-01", lastDay: "2026-11-28" };

/** Số điểm của đường giữ chân giả (0..100). */
const CURVE_STEPS = 100;

/** Sai số so sánh tỉ lệ thực. */
const RATIO_EPSILON = 1e-9;

/** Số mili giây trong một ngày. */
const MS_PER_DAY = 86_400_000;

/** Video giả đăng cách đây bấy nhiêu ngày (đủ 48 giờ). */
const PUBLISHED_DAYS_AGO = 3;

/** Yêu cầu AI được ghi lại. */
type CapturedRequest = {
  /** Chỉ dẫn hệ thống. */
  system: string;
  /** Nội dung người dùng. */
  prompt: string;
};

/** Biến thể dữ liệu giả của ca Analyst. */
type AnalystVariant = {
  /** Có EDL và shot đạo diễn phủ điểm rơi. */
  withDirector: boolean;
  /** Có số đo CTR ảnh thu nhỏ. */
  withReach: boolean;
};

/** Hàm sinh chuỗi hoặc JSON từ yêu cầu AI. */
type CaptureHandler = (request: CapturedRequest) => Promise<unknown>;

/** Điểm trên đường giữ chân giả. */
type CurvePoint = {
  /** Tỉ lệ thời điểm trong video (0..1). */
  ratio: number;
  /** Tỉ lệ người xem còn lại. */
  watch: number;
  /** Giữ chân tương đối so với video cùng độ dài. */
  relative: number;
};

/** Shot đạo diễn giả. */
const SHOTS: DirectorShot[] = [
  { id: shotIdOf(0), start: 0, end: 12, kind: "map" },
  { id: shotIdOf(1), start: 12, end: 30 },
  { id: shotIdOf(2), start: 30, end: 41.5, kind: "art" },
];

/** Lời kể giả; câu thứ hai dài hơn 80 ký tự để chạm nhánh cắt xem trước. */
const CUES: Cue[] = [
  { start: 0, end: 12, text: "Đêm ấy gió thổi lạnh trên đồi." },
  { start: 12, end: 30, text: "Ông lão mở cửa bước ra, nhìn về phía con đường làng đã vắng bóng người suốt nhiều năm trời qua." },
  { start: 30, end: 41.5, text: "Tiếng chuông chùa ngân dài." },
];

/** Bài học giả (rỗng và có nội dung) cho nhánh `lessons`. */
const LESSONS = "BÀI HỌC GIẢ:\n- quy tắc một\n- quy tắc hai (đang thử)";

/** Lỗi QC giả cho vòng sửa. */
const ISSUES: QcIssue[] = [
  { at: 3, until: 9, criterion: "pacing", severity: "major", note: "Nhịp chậm", suggestion: "Cắt ngắn", shotIds: [shotIdOf(0)] },
  { at: 31, until: 35, criterion: "visualMatch", severity: "minor", note: "Hình lạc cảnh", suggestion: "Đổi ảnh" },
];

/** Provider giả ghi lại yêu cầu `generateJson`/`generateText` đầu tiên. */
function capturingProvider(captured: CapturedRequest[]): never {
  const record: CaptureHandler = async request => {
    captured.push({ system: request.system, prompt: request.prompt });

    return { insight: "ghi chú", rule: null, proposals: [], risks: [], text: "" };
  };
  const text: CaptureHandler = async request => {
    captured.push({ system: request.system, prompt: request.prompt });

    return "dòng một\ndòng hai";
  };
  const provider = { name: "fake", generateJson: record, generateText: text };

  return provider as never;
}

/** Một yêu cầu AI thành một đoạn golden có nhãn theo thứ tự gọi. */
function toSection(request: CapturedRequest, index: number): string {
  const section = joinGolden({ [`system#${index}`]: request.system, [`prompt#${index}`]: request.prompt });

  return section;
}

/** Ghép các yêu cầu đã ghi thành một chuỗi golden. */
function joinCaptured(captured: CapturedRequest[]): string {
  const sections = captured.map(toSection);
  const joined = sections.join("\n");

  return joined;
}

/** Tay cầm `CrewRecorder` giả không chạm DB. */
function fakeRecorder(): CrewRecorder {
  const noop = async () => undefined;
  const jobHandle = { done: noop, returned: noop, fail: noop, skip: noop };
  const recorder = { start: async () => jobHandle };

  return recorder as unknown as CrewRecorder;
}

/** Đường giữ chân giả có đúng một cú rơi tại tỉ lệ `atRatio`. */
function retentionCurve(atRatio: number, dropPct: number): CurvePoint[] {
  const points: CurvePoint[] = [];
  let watch = 1;
  for (let step = 0; step <= CURVE_STEPS; step += 1) {
    const ratio = step / CURVE_STEPS;
    if (Math.abs(ratio - atRatio) < RATIO_EPSILON) {
      watch -= dropPct;
    }
    points.push({ ratio, watch, relative: 1 });
  }

  return points;
}

/** Truyện giả 5 đoạn dài bằng nhau. */
function chapterContent(): string {
  const paragraphs = Array.from({ length: CHAPTER_PARAGRAPHS }, (_item, index) => `Đoạn số ${index + 1}: ${"lời kể ".repeat(PARAGRAPH_REPEATS)}`);
  const content = paragraphs.join("\n\n");

  return content;
}

/** Phụ thuộc giả của Analyst; `variant` quyết định có EDL/shot đạo diễn và số đo CTR hay không. */
function analystDeps(variant: AnalystVariant): Partial<AnalystDeps> {
  const publishedMs = Date.now() - PUBLISHED_DAYS_AGO * MS_PER_DAY;
  const video = { id: 7, youtubeVideoId: "yt-7", durationSec: ANALYST_VIDEO_SECONDS, publishAt: new Date(publishedMs) };
  const wholeVideoShot: DirectorShot = { ...SHOTS[0], end: ANALYST_VIDEO_SECONDS };
  const edl = variant.withDirector ? defaultEdl([wholeVideoShot], CHANNEL_LIFE) : null;
  const narration = { shots: [wholeVideoShot], narrationByShotId: { [wholeVideoShot.id]: "Ông lão mở cửa bước ra" } };
  const reach = variant.withReach ? REACH : null;
  const noop = async () => undefined;

  const deps: Partial<AnalystDeps> = {
    channelVideos: async () => [video],
    analyzedVideoIds: async () => new Set<number>(),
    filmEditorEdl: async () => edl,
    directorShots: async () => (variant.withDirector ? narration : null),
    chapterContent: async () => chapterContent(),
    retentionCurve: async () => retentionCurve(DROP_AT_RATIO, DROP_AMOUNT),
    trialLessons: async () => [],
    activeLessonCount: async () => 0,
    insertLesson: noop,
    updateLessonStatus: noop,
    appendTrialVideo: noop,
    lastEvaluatedDay: async () => null,
    thumbnailReach: async () => reach,
    markEvaluatedDay: noop,
  };

  return deps;
}

/** Chạy Analyst với dữ liệu giả và trả prompt gửi AI. */
async function analystCase(variant: AnalystVariant): Promise<string> {
  const captured: CapturedRequest[] = [];
  const provider = capturingProvider(captured);
  const recorder = fakeRecorder();
  const deps = analystDeps(variant);
  await runAnalyst({ channel: CHANNEL_LIFE, provider, recorder, deps });
  const joined = joinCaptured(captured);

  return joined;
}

/** Chạy bản tin ngày với số liệu giả và trả prompt gửi AI. */
async function dailyBriefCase(): Promise<string> {
  const captured: CapturedRequest[] = [];
  const noop = async () => undefined;
  await dailyBrief({
    provider: capturingProvider(captured),
    recorder: fakeRecorder(),
    deps: {
      recentJobs: async () => [],
      publishedYesterday: async () => [{ id: 3, title: "Tiêu đề thử", channel: "chuyen-doi" }],
      lessonsOverview: async () => ({ newRules: [{ role: "writer", channel: "chuyen-doi", rule: "Quy tắc giả" }], activeCount: 2, retiredCount: 1 }),
      lastBriefDay: async () => null,
      saveBrief: noop,
      notify: async () => true,
    },
  });

  return joinCaptured(captured);
}

/** Chạy Research với outlier giả (không dùng Grok) và trả prompt gửi AI. */
async function researchCase(): Promise<string> {
  const captured: CapturedRequest[] = [];
  const outliers = [{ videoId: "v1", title: "Video đối thủ", views: 120000, publishedAt: new Date(), channelId: "UC1", channelMedian: 20000 }];
  const provider = capturingProvider(captured);
  const previous = process.env.GROK_AUTH_JSON;

  delete process.env.GROK_AUTH_JSON;
  try {
    await proposeTopics({ channel: CHANNEL_HISTORY, outliers, textProvider: provider });
  } finally {
    if (previous !== undefined) {
      process.env.GROK_AUTH_JSON = previous;
    }
  }

  return joinCaptured(captured);
}

/** Chạy Retention Editor với router bị thay `generateJson` và trả prompt gửi AI. */
async function retentionCase(): Promise<string> {
  const captured: CapturedRequest[] = [];
  const router = textProvider() as unknown as { generateJson: CaptureHandler };
  const original = router.generateJson;

  router.generateJson = async request => {
    captured.push({ system: request.system, prompt: request.prompt });

    return { risks: [] };
  };
  try {
    await runRetentionEditor({ edl: defaultEdl(SHOTS, CHANNEL_LIFE), script: "Kịch bản giả.", lessons: LESSONS });
  } finally {
    router.generateJson = original;
  }

  return joinCaptured(captured);
}

/** Dựng prompt Film Editor theo loại mẫu; chỉ chạy khi golden cần (kho prompt đã nạp). */
function filmEditorPrompt(channel: ChannelId, kind: string): { system: string; prompt: string } {
  const firstShots = SHOTS.slice(0, 2);
  const lastShots = SHOTS.slice(2);
  const builders: Record<string, () => { system: string; prompt: string }> = {
    window: () => filmEditorWindowPrompt({ channel, lessons: LESSONS, cues: CUES, from: 0, to: 600, windowShots: firstShots, contextShots: lastShots }),
    window_empty: () => filmEditorWindowPrompt({ channel, lessons: "", cues: CUES, from: 600, to: 1200, windowShots: SHOTS, contextShots: [] }),
    coldopen: () => filmEditorColdOpenPrompt({ channel, lessons: LESSONS, shots: SHOTS, cues: CUES }),
    patch: () => filmEditorPatchPrompt({ channel, lessons: "", issues: ISSUES, shots: firstShots, cues: CUES }),
  };
  const built = builders[kind]();

  return built;
}

/** Mẫu golden prompt Film Editor cho một kênh. */
function filmEditorCases(channel: ChannelId): GoldenCase[] {
  const tag = channel === CHANNEL_HISTORY ? "lichsu" : "chuyendoi";
  const names: Record<string, string> = { window: "window", window_empty: "window_empty", coldopen: "coldopen", patch: "patch" };
  const cases = Object.entries(names).map(([kind, name]) => ({
    name: `crew_film_${name}_${tag}`,
    run: () => joinGolden(filmEditorPrompt(channel, kind)),
  }));

  return cases;
}

/** Mẫu golden của nhóm crew. */
export const CREW_GOLDEN_CASES: GoldenCase[] = [
  ...CHANNELS.flatMap(filmEditorCases),
  { name: "crew_analyst_estimated", run: () => analystCase({ withDirector: false, withReach: false }) },
  { name: "crew_analyst_director_reach", run: () => analystCase({ withDirector: true, withReach: true }) },
  { name: "crew_daily_brief", run: dailyBriefCase },
  { name: "crew_research", run: researchCase },
  { name: "crew_retention", run: retentionCase },
  { name: "crew_lessons_apply", run: () => withCrewLessons({ text: "Văn bản gốc.", lessons: LESSONS }) },
];
