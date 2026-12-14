/**
 * Đo OFFLINE cổng mở đầu chuyện đời trên truyện thật (LIFE-OPENING-PROMISE P7) — CHỈ ĐỌC DB, không ghi.
 * CLI: pnpm exec tsx --env-file-if-exists=.env.local scripts/life-opening-audit.mts [số truyện=5] [--video=8] [--ai]
 * Không có --ai: không gọi AI (C3/C4 cần teaser nên in "-"). Có --ai: chạy attachLifeTeaser trên BẢN SAO content rồi in teaser + nối + C1–C4 (tốn lượt AI).
 */
import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { chapters, series, videos } from "@/db/schema";
import { LIFE_GENRE } from "@/lib/story/life";
import { lifePromiseOf, thumbKeepsPromise } from "@/lib/story/life-promise";
import { bodyEventIssues, hookIssues, LIFE_HOOK_CHARS, lifeNarratorFirstPerson, lifeTeaserIssues, splitLifeTeaser } from "@/lib/story/life-teaser";
import { readStatsSnapshot } from "@/lib/youtube-stats";

/** Số truyện in mặc định. */
const DEFAULT_STORY_COUNT = 5;

/** Video chứng minh lỗi: mở đầu 1300 ký tự tả cảnh, không biến cố. */
const DEFAULT_PROOF_VIDEO_ID = 8;

/** Giây trong một phút. */
const SECONDS_PER_MINUTE = 60;

/** Video cũ đã đăng dài từ ngần này phút có đường giữ chân (~78–90 phút, nới hai đầu). */
const OLD_VIDEO_MIN_MINUTES = 70;

/** Video cũ đã đăng dài tới ngần này phút. */
const OLD_VIDEO_MAX_MINUTES = 95;

/** Truyện ngắn hơn ngần này ký tự là chỗ giữ chỗ ("Đã làm ở DB cũ"), không đo. */
const MIN_STORY_CHARS = 5000;

/** Số ký tự đầu thân in ra để mắt người soi. */
const PREVIEW_CHARS = 160;

/** Số video nhiều view nhất đem soi C2 (ước tỉ lệ báo sai trên truyện người xem giữ tốt). */
const TOP_VIEWED_COUNT = 8;

/** Số truyện đầu (theo id) dùng để chỉnh lexicon; phần còn lại là tập kiểm giữ nguyên để không overfit. */
const TUNING_SET_SIZE = 15;

/** Hệ số đổi tỉ lệ sang phần trăm. */
const PERCENT = 100;

/** Tiền tố cờ chọn video chứng minh lỗi. */
const VIDEO_FLAG_PREFIX = "--video=";

/** Nhãn một tiêu chí đạt. */
const PASS_LABEL = "đạt";

/** Nhãn một tiêu chí trượt. */
const FAIL_LABEL = "TRƯỢT";

/** Nhãn tiêu chí không áp dụng được với truyện này. */
const NOT_APPLICABLE = "-";

/** Tham số dòng lệnh của lần đo. */
type AuditArgs = {
  /** Số truyện in. */
  storyCount: number;
  /** Id video chứng minh lỗi, luôn được đưa vào mẫu. */
  proofVideoId: number;
  /** Có chạy bước teaser AI trên bản sao không. */
  shouldRunAi: boolean;
};

/** Đọc tham số dòng lệnh (thiếu thì dùng mặc định). */
function readArgs(argv: readonly string[]): AuditArgs {
  const flags = argv.slice(2);
  const videoArg = flags.find((flag) => flag.startsWith(VIDEO_FLAG_PREFIX));
  const positional = flags.find((flag) => /^\d+$/.test(flag));
  const storyCount = positional ? Number(positional) : DEFAULT_STORY_COUNT;
  const proofVideoId = videoArg ? Number(videoArg.slice(VIDEO_FLAG_PREFIX.length)) : DEFAULT_PROOF_VIDEO_ID;
  const shouldRunAi = flags.includes("--ai");

  return { storyCount, proofVideoId, shouldRunAi };
}

/** Truy vấn: mọi video chuyện đời có nội dung, cũ → mới (chỉ SELECT). */
const queryLifeStories = () =>
  db()
    .select({
      videoId: videos.id,
      chapterTitle: chapters.title,
      outline: chapters.outline,
      content: chapters.content,
      meta: videos.meta,
      durationSec: videos.durationSec,
      youtubeVideoId: videos.youtubeVideoId,
    })
    .from(videos)
    .innerJoin(chapters, eq(chapters.id, videos.chapterId))
    .innerJoin(series, eq(series.id, chapters.seriesId))
    .where(and(eq(series.genre, LIFE_GENRE), ne(chapters.content, "")))
    .orderBy(asc(videos.id));

/** Một video chuyện đời đọc từ DB. */
type StoryRow = Awaited<ReturnType<typeof queryLifeStories>>[number];

/** Video đã đăng, dài trong khoảng của video cũ có đường giữ chân. */
function isOldPublished(row: StoryRow): boolean {
  const minutes = (row.durationSec ?? 0) / SECONDS_PER_MINUTE;
  const isInRange = minutes >= OLD_VIDEO_MIN_MINUTES && minutes <= OLD_VIDEO_MAX_MINUTES;

  return Boolean(row.youtubeVideoId) && isInRange;
}

/** Chọn truyện in: video chứng minh lỗi trước, rồi video cũ đã đăng 70–95 phút (có retention), rồi video mới nhất. */
function pickStories(rows: readonly StoryRow[], args: AuditArgs): StoryRow[] {
  const proof = rows.filter((row) => row.videoId === args.proofVideoId);
  const old = rows.filter((row) => isOldPublished(row) && row.videoId !== args.proofVideoId);
  const recent = [...rows].reverse().filter((row) => !proof.includes(row) && !old.includes(row));
  const wantedOld = old.slice(0, args.storyCount - proof.length);
  const ordered = [...proof, ...wantedOld, ...recent];

  return ordered.slice(0, args.storyCount);
}

/** Một dòng kết quả đo của một truyện. */
type AuditLine = {
  /** Id video. */
  video: number;
  /** Số phút của video đã dựng. */
  minutes: number | null;
  /** Tiêu đề chương (cắt). */
  title: string;
  /** C1 trên đầu content HIỆN TẠI (truyện cũ chưa có teaser nên mở đầu thân đóng vai đầu video). */
  c1HeadNow: string;
  /** C2 trên thân: biến cố trong 1300 ký tự đầu. */
  c2Event: string;
  /** C3+C4 trên teaser đã có (chỉ khi content đã có teaser). */
  c3c4Teaser: string;
  /** Chữ thumbnail đã lưu ở meta (chỉ có khi từng làm lại thumbnail). */
  thumbnail: string;
  /** Chữ thumbnail so với cặp vai của tiêu đề. */
  thumbRoles: string;
  /** Tiêu đề đã đăng so với chapters.title. */
  publishedTitle: string;
};

/** Nhãn đạt/trượt theo danh sách lỗi. */
function verdict(issues: readonly string[]): string {
  return issues.length ? FAIL_LABEL : PASS_LABEL;
}

/** Nhãn so chữ thumbnail đã lưu với vai vế của lời hứa. */
function thumbRolesLabel(thumbnail: string, isOnPromise: boolean): string {
  if (!thumbnail) {
    return NOT_APPLICABLE;
  }

  return isOnPromise ? "đúng vai" : "LỆCH VAI";
}

/** Đo một truyện (không ghi). */
function auditStory(row: StoryRow): AuditLine {
  const parts = splitLifeTeaser(row.content);
  const promise = lifePromiseOf({ title: row.chapterTitle, outline: row.outline });
  const thumbnail = row.meta?.thumbnailText ?? "";
  const gateInput = { content: row.content, promise, narratorFirstPerson: lifeNarratorFirstPerson(row.outline) };
  const teaserVerdict = parts.teaser === null ? NOT_APPLICABLE : verdict(lifeTeaserIssues(gateInput));
  const hasPublishedTitleChanged = Boolean(row.meta?.title) && row.meta?.title !== row.chapterTitle;
  const minutes = row.durationSec ? Math.round(row.durationSec / SECONDS_PER_MINUTE) : null;
  const isOnPromise = thumbKeepsPromise(thumbnail, promise);

  const line: AuditLine = {
    video: row.videoId,
    minutes,
    title: row.chapterTitle.slice(0, 48),
    c1HeadNow: verdict(hookIssues(parts.teaser ?? parts.body)),
    c2Event: verdict(bodyEventIssues(parts.body)),
    c3c4Teaser: teaserVerdict,
    thumbnail: thumbnail || "(chưa lưu)",
    thumbRoles: thumbRolesLabel(thumbnail, isOnPromise),
    publishedTitle: hasPublishedTitleChanged ? "ĐÃ ĐỔI" : "khớp",
  };

  return line;
}

/** C2 trượt trên thân của video. */
function failsC2(row: StoryRow): boolean {
  const body = splitLifeTeaser(row.content).body;

  return bodyEventIssues(body).length > 0;
}

/** Tỉ lệ phần trăm làm tròn. */
function percentOf(part: number, total: number): number {
  const share = (PERCENT * part) / Math.max(total, 1);
  const percent = Math.round(share);

  return percent;
}

/** Lượt xem YouTube của video theo snapshot thống kê (0 nếu chưa có). */
function viewsOf(row: StoryRow, views: Readonly<Record<string, { views?: number } | undefined>>): number {
  const stat = views[row.youtubeVideoId ?? ""];

  return stat?.views ?? 0;
}

/** In tỉ lệ C2 trượt: toàn bộ, đã đăng, và nhóm nhiều view nhất (proxy cho truyện người xem giữ tốt — DB không lưu retention). */
async function printC2FalseAlarmEstimate(rows: readonly StoryRow[]): Promise<void> {
  const failed = rows.filter(failsC2);
  const published = rows.filter((row) => row.youtubeVideoId);
  const stats = await readStatsSnapshot();
  const byViews = [...published].sort((left, right) => viewsOf(right, stats.videos) - viewsOf(left, stats.videos));
  const topViewed = byViews.slice(0, TOP_VIEWED_COUNT);
  const topLines = topViewed.map((row) => `#${row.videoId} ${viewsOf(row, stats.videos)} view — C2 ${failsC2(row) ? FAIL_LABEL : PASS_LABEL}`);
  const failedPublished = published.filter(failsC2);
  const failedTop = topViewed.filter(failsC2);
  const overallPercent = percentOf(failed.length, rows.length);

  console.log(`\nC2 trượt: ${failed.length}/${rows.length} (${overallPercent}%) video đủ nội dung; đã đăng: ${failedPublished.length}/${published.length}.`);
  console.log(`${TOP_VIEWED_COUNT} video đã đăng nhiều view nhất (proxy người xem giữ tốt): ${topLines.join(" | ")}`);
  const tuning = rows.slice(0, TUNING_SET_SIZE);
  const holdout = rows.slice(TUNING_SET_SIZE);
  const holdoutFailed = holdout.filter(failsC2).length;
  console.log(`Tập chỉnh (${tuning.length} truyện đầu): C2 trượt ${tuning.filter(failsC2).length}; tập kiểm (${holdout.length} truyện còn lại): C2 trượt ${holdoutFailed}/${holdout.length} (${percentOf(holdoutFailed, holdout.length)}%).`);
  console.log(`→ báo sai ước (C2 trượt ở nhóm nhiều view): ${failedTop.length}/${topViewed.length}.`);
}

/** Chạy attachLifeTeaser trên bản sao content và in teaser + câu nối + lỗi C1–C4 (chỉ khi có --ai; tốn lượt AI). */
async function printAiTeaser(row: StoryRow): Promise<void> {
  const aiModule = await import("@/lib/ai");
  const stepModule = await import("@/lib/story/life-teaser-step");
  const { textProvider } = aiModule;
  const { attachLifeTeaser } = stepModule;
  const promise = lifePromiseOf({ title: row.chapterTitle, outline: row.outline });
  const narratorFirstPerson = lifeNarratorFirstPerson(row.outline);
  const attached = await attachLifeTeaser({ content: row.content, promise, narratorFirstPerson, ai: textProvider() });
  const parts = splitLifeTeaser(attached.content);
  const remaining = lifeTeaserIssues({ content: attached.content, promise, narratorFirstPerson });

  console.log(`\n── --ai video #${row.videoId}: ${attached.warning ?? "teaser đạt C1–C4"}`);
  console.log(`   teaser: ${parts.teaser ?? "(không)"}\n   nối: ${parts.bridge ?? "(không)"}\n   lỗi còn lại: ${JSON.stringify(remaining)}`);
}

/** Xem trước đầu truyện (gộp khoảng trắng, cắt ngắn). */
function previewOf(content: string): string {
  const preview = content.replace(/\s+/g, " ").slice(0, PREVIEW_CHARS);

  return preview;
}

/** Số video có chữ thumbnail lưu trong DB mà nhắc vai vế ngoài tiêu đề, trên tổng số video có chữ thumbnail. */
function countOffPromiseThumbnails(rows: readonly StoryRow[]): { off: number; total: number } {
  const withThumbnail = rows.filter((row) => row.meta?.thumbnailText);
  const isOff = (row: StoryRow) => !thumbKeepsPromise(row.meta?.thumbnailText ?? "", lifePromiseOf({ title: row.chapterTitle, outline: row.outline }));

  const off = withThumbnail.filter(isOff).length;

  return { off, total: withThumbnail.length };
}

/** Chạy lần đo: đọc DB, in bảng + tỉ lệ; `--ai` thì chạy thêm bước teaser trên bản sao. */
async function main(): Promise<void> {
  const args = readArgs(process.argv);
  const allRows = await queryLifeStories();
  const rows = allRows.filter((row) => row.content.length >= MIN_STORY_CHARS);
  const picked = pickStories(rows, args);
  const auditLines = picked.map(auditStory);
  const thumbnails = countOffPromiseThumbnails(rows);

  console.log(`Đọc ${rows.length}/${allRows.length} video chuyện đời đủ nội dung (CHỈ ĐỌC DB). C1 đo ${LIFE_HOOK_CHARS} ký tự đầu content hiện tại (chưa có teaser).\n`);
  console.table(auditLines);
  for (const row of picked) {
    console.log(`#${row.videoId} mở đầu: ${previewOf(row.content)}…`);
  }

  await printC2FalseAlarmEstimate(rows);
  console.log(`Thumbnail lệch vai vế so với tiêu đề: ${thumbnails.off}/${thumbnails.total} video có chữ thumbnail lưu trong DB (meta.thumbnailText chỉ có sau lifethumbs).`);
  if (args.shouldRunAi) {
    for (const row of picked) {
      await printAiTeaser(row);
    }
  }
}

await main();
process.exit(0);
