import { z } from "zod";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { DetectivePromptKey } from "@/lib/prompts/enums/DetectivePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import vocabulary from "../../ve2d/kho/tu-vung.json";
import type { Cast } from "./cast";
import { askUntilValid } from "./ask-until-valid";
import { reviewCover } from "./cover-review";
import { BOOKS } from "./writer/book-shelf";

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const CLOCK_DIGITS = 2;
const YOUTUBE_FIRST_MARK_SECONDS = 0;
const COPY_TOKENS = 8000;
const TITLE_PROBLEM_PREFIX = "tiêu đề: ";
const LIMITS = {
  titleMin: 40, titleMax: 100, marksMin: 5, marksMax: 24, markChars: 60, markGapSeconds: 10,
  tagsMin: 5, tagsMax: 15, headlineChars: 22, labelChars: 18, introMin: 150, introMax: 1500,
} as const;

const STORY_KIND = { realCase: "an_co_that", novel: "tieu_thuyet" } as const;
const REAL_CASE_NOTE = "Đây là án có thật, kể lại theo tư liệu đã xuất bản. Các giả thuyết trong video là của những người nghiên cứu, không phải lời kết tội. Lời thoại được dịch và rút gọn. Giọng đọc và hình minh họa có sử dụng AI.";
const MUSIC_CREDIT = 'Nhạc nền: "Long Note Four", "Heart of Nowhere", "Long Note Two", "Darkest Child" của Kevin MacLeod (incompetech.com), giấy phép CC BY 4.0: https://creativecommons.org/licenses/by/4.0/';
const AI_NOTE = "Giọng đọc và hình minh họa có sử dụng AI.";
const REAL_CASE_HASHTAGS = "#vuancothat #trinhtham #kyan";
const NOVEL_HASHTAGS = "#truyentrinhtham #trinhtham #truyenaudio";

/** Mối đe doạ trên bìa: bóng đen không rõ mặt của một vai, hoặc một đồ vật. */
const THREAT = { shadow: "bong", object: "do_vat" } as const;

/** Cười hoặc ngủ làm bìa mất vẻ đe doạ. */
const CALM_MOODS: readonly string[] = ["cuoi", "ngu"];
const COVER_MOODS = vocabulary.camXuc.filter((mood) => !CALM_MOODS.includes(mood));
/** Đồ vật có "mau" tự in chữ mẫu của truyện khác khi không được đưa chữ, nên không lên bìa. */
const COVER_OBJECTS = Object.entries(vocabulary.doVat).flatMap(([key, art]) => ("mau" in art ? [] : [key]));
const NARRATOR = "nguoi_dan";
/** Danh sách đóng: nhãn bìa là chữ tự do nên không dùng làm bằng chứng tiêu đề có tên nhân vật. */
const FAMOUS_CHARACTERS: readonly string[] = ["sherlock holmes", "arsène lupin"];
/** Chữ thường để không cắt nhầm tên truyện có chữ "Của". */
const AUTHOR_SEPARATOR = " của ";

const coverSchema = z.object({
  chu: z.string(), chuVang: z.string(), nhan: z.string(), nen: z.string(),
  nguoi: z.object({ ai: z.string(), cam: z.string() }),
  deDoa: z.object({ kieu: z.enum([THREAT.shadow, THREAT.object]), ma: z.string() }),
});

/** Bộ chữ đăng kèm video do AI viết. */
export const copySchema = z.object({
  loai: z.enum([STORY_KIND.realCase, STORY_KIND.novel]), nguon: z.string(),
  tieuDe: z.string(), gioiThieu: z.string(), cauHoi: z.string(),
  moc: z.array(z.object({ doan: z.number().int(), chu: z.string() })), the: z.array(z.string()),
  bia: coverSchema,
});

/** Chữ đăng kèm video, đã đúng khuôn. */
export type EpisodeCopy = z.infer<typeof copySchema>;

/** Phần ảnh bìa trong bộ chữ. */
export type EpisodeCover = EpisodeCopy["bia"];

/** Mốc bắt đầu của một đoạn trong video. */
export interface SectionMark {
  /** Số thứ tự đoạn, từ 1. */
  section: number;
  /** Giây bắt đầu. */
  start: number;
}

/** Thứ cần để viết chữ đăng kèm video. */
export interface CopyRequest {
  /** Bộ định tuyến AI. */
  ai: RoutedTextProvider;
  /** Kịch bản đã duyệt. */
  script: string;
  /** Tiêu đề các đoạn. */
  headings: readonly string[];
  /** Mốc các đoạn. */
  marks: readonly SectionMark[];
  /** Dàn vai của tập. */
  cast: Cast;
}

type CopyContext = Pick<CopyRequest, "marks" | "cast">;

const outside = (length: number, min: number, max: number) => length < min || length > max;

function startsBySection(marks: readonly SectionMark[]): Map<number, number> {
  const entries = marks.map(({ section, start }) => [section, start] as const);

  return new Map(entries);
}

function isAccentOf(headline: string, accent: string): boolean {
  const words = headline.trim().split(/\s+/);
  const accentWords = accent.trim().split(/\s+/);
  const lastWords = words.slice(-accentWords.length);
  const isSameWords = lastWords.join(" ") === accentWords.join(" ");
  const isTwoTone = words.length === 1 || accentWords.length < words.length;

  return accent.trim() !== "" && isSameWords && isTwoTone;
}

function coverProblems({ chu: headline, chuVang: accent, nhan: label, nen, nguoi, deDoa }: EpisodeCover, cast: Cast): string[] {
  const isShadow = deDoa.kieu === THREAT.shadow;
  const threats = isShadow ? Object.keys(cast) : COVER_OBJECTS;
  const rules: [boolean, string][] = [
    [outside(headline.length, 1, LIMITS.headlineChars), `chữ lớn ảnh bìa phải từ 1 tới ${LIMITS.headlineChars} ký tự, đang ${headline.length}`],
    [!isAccentOf(headline, accent), `chuVang "${accent}" phải là một hoặc vài từ cuối, không phải toàn bộ, của chữ lớn "${headline}"`],
    [outside(label.trim().length, 1, LIMITS.labelChars), `nhãn ảnh bìa phải từ 1 tới ${LIMITS.labelChars} ký tự: ${label}`],
    [!Object.hasOwn(vocabulary.nen, nen), `ảnh bìa không có nền ${nen}`],
    [!Object.hasOwn(cast, nguoi.ai), `ảnh bìa không có nhân vật ${nguoi.ai}`],
    [[nguoi.ai, deDoa.ma].includes(NARRATOR), "ảnh bìa không dùng người dẫn chuyện, chọn nhân vật trong truyện"],
    [!COVER_MOODS.includes(nguoi.cam), `ảnh bìa không có cảm xúc ${nguoi.cam}`],
    [!threats.includes(deDoa.ma), `mối đe doạ kiểu ${deDoa.kieu} không có mã ${deDoa.ma}`],
    [isShadow && deDoa.ma === nguoi.ai, "bóng đen phải là người khác với người trên bìa"],
  ];

  return rules.flatMap(([failed, message]) => (failed ? [message] : []));
}

const comparable = (text: string) => text.normalize("NFC").trim().toLowerCase();

function workNameOf(source: string): string {
  const book = BOOKS.find(({ title }) => comparable(source).includes(comparable(title)));
  const authorStart = source.lastIndexOf(AUTHOR_SEPARATOR);
  const beforeAuthor = authorStart === -1 ? source : source.slice(0, authorStart);

  return book?.title ?? beforeAuthor.trim();
}

function isTitleRecognizable({ nguon, tieuDe }: EpisodeCopy): boolean {
  const title = comparable(tieuDe);
  const workName = comparable(workNameOf(nguon));
  const acceptedNames = [workName, ...FAMOUS_CHARACTERS];

  return acceptedNames.some((name) => title.includes(name));
}

/**
 * Chấm bộ chữ trước khi dùng.
 * @param copy - bộ chữ AI viết
 * @param context - mốc đoạn và dàn vai của tập
 * @returns các lỗi để AI sửa, rỗng khi đạt
 */
export function copyProblems(copy: EpisodeCopy, { marks, cast }: CopyContext): string[] {
  const { loai, nguon, tieuDe, gioiThieu, cauHoi, moc, the, bia } = copy;
  const startOf = startsBySection(marks);
  const starts = moc.map(({ doan }) => startOf.get(doan) ?? Number.NaN);
  const disordered = starts.some((start, index) => index > 0 && !(start - starts[index - 1] >= LIMITS.markGapSeconds));
  const rules: [boolean, string][] = [
    [outside(tieuDe.length, LIMITS.titleMin, LIMITS.titleMax), `tiêu đề phải từ ${LIMITS.titleMin} tới ${LIMITS.titleMax} ký tự, đang ${tieuDe.length}`],
    [outside(gioiThieu.length, LIMITS.introMin, LIMITS.introMax), `giới thiệu phải từ ${LIMITS.introMin} tới ${LIMITS.introMax} ký tự`],
    [loai === STORY_KIND.novel && nguon.trim() === "", "tiểu thuyết thì nguon phải có tên tác phẩm và tác giả"],
    [loai === STORY_KIND.novel && !isTitleRecognizable(copy), `tiêu đề tiểu thuyết phải có nguyên văn tên truyện "${workNameOf(nguon)}" hoặc "Sherlock Holmes", "Arsène Lupin" nếu truyện có nhân vật đó, rồi mới tới chi tiết gây tò mò`],
    [cauHoi.trim() === "", "thiếu câu hỏi cho khán giả"],
    [outside(moc.length, LIMITS.marksMin, LIMITS.marksMax), `phải có ${LIMITS.marksMin} tới ${LIMITS.marksMax} mốc`],
    [moc[0]?.doan !== 1, "mốc đầu phải là đoạn 1"],
    [starts.some(Number.isNaN) || disordered, "mốc phải trỏ đoạn có thật và tăng dần"],
    [moc.some(({ chu }) => outside(chu.length, 1, LIMITS.markChars)), `chữ mỗi mốc phải từ 1 tới ${LIMITS.markChars} ký tự`],
    [outside(the.length, LIMITS.tagsMin, LIMITS.tagsMax), `phải có ${LIMITS.tagsMin} tới ${LIMITS.tagsMax} thẻ`],
  ];
  const textProblems = rules.flatMap(([failed, message]) => (failed ? [message] : []));

  return [...textProblems, ...coverProblems(bia, cast)];
}

function shortened(text: string, limit: number): string {
  if (text.length <= limit) {
    return text;
  }

  const words = text.trim().split(/\s+/);
  while (words.length > 1 && words.join(" ").length > limit) {
    words.pop();
  }

  return words.join(" ");
}

/**
 * Rút chữ ảnh bìa về đúng mức, chỉ cắt ở ranh giới từ.
 * @param copy - bộ chữ AI viết
 * @returns bộ chữ với chữ bìa đã rút
 */
export function shortenCover(copy: EpisodeCopy): EpisodeCopy {
  const chu = shortened(copy.bia.chu, LIMITS.headlineChars);
  const nhan = shortened(copy.bia.nhan, LIMITS.labelChars);
  const lastWord = chu.trim().split(/\s+/).slice(-1).join("");
  const chuVang = isAccentOf(chu, copy.bia.chuVang) ? copy.bia.chuVang : lastWord;

  return { ...copy, bia: { ...copy.bia, chu, chuVang, nhan } };
}

function clock(seconds: number): string {
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / SECONDS_PER_HOUR);
  const inHour = whole % SECONDS_PER_HOUR;
  const minutes = Math.floor(inHour / SECONDS_PER_MINUTE);
  const rest = whole % SECONDS_PER_MINUTE;
  const padded = [minutes, rest].map(twoDigits).join(":");

  return hours > 0 ? `${hours}:${padded}` : padded;
}

function twoDigits(part: number): string {
  return String(part).padStart(CLOCK_DIGITS, "0");
}

function describeEntry([key, { ta }]: [string, { ta: string }]): string {
  const line = `${key} = ${ta}`;

  return line;
}

function describeAll(table: Readonly<Record<string, { ta: string }>>): string {
  const entries = Object.entries(table);
  const lines = entries.map(describeEntry);

  return lines.join("\n");
}

function numberedHeading(heading: string, index: number): string {
  const position = index + 1;
  const line = `${position}. ${heading}`;

  return line;
}

function chapterLine({ doan, chu }: EpisodeCopy["moc"][number], index: number, startOf: ReadonlyMap<number, number>): string {
  const start = index === 0 ? YOUTUBE_FIRST_MARK_SECONDS : startOf.get(doan) ?? 0;
  const time = clock(start);
  const line = `${time} ${chu}`;

  return line;
}

/**
 * Dựng mô tả YouTube: giới thiệu, câu hỏi, mốc thời gian, lời lưu ý và ghi công nhạc.
 * @param copy - bộ chữ đã đạt
 * @param marks - mốc các đoạn
 * @returns mô tả hoàn chỉnh
 */
export function describeEpisode({ loai, nguon, gioiThieu, cauHoi, moc }: EpisodeCopy, marks: readonly SectionMark[]): string {
  const startOf = startsBySection(marks);
  const chapterLines = moc.map((mark, index) => chapterLine(mark, index, startOf));
  const intro = gioiThieu.trim();
  const question = cauHoi.trim();
  const chapterList = chapterLines.join("\n");
  const isNovel = loai === STORY_KIND.novel;
  const note = isNovel ? `Truyện kể lại từ ${nguon.trim()}. ${AI_NOTE}` : REAL_CASE_NOTE;
  const hashtags = isNovel ? NOVEL_HASHTAGS : REAL_CASE_HASHTAGS;
  const blocks = [intro, question, chapterList, note, MUSIC_CREDIT, hashtags];

  return blocks.join("\n\n");
}

function numberedSections(headings: CopyRequest["headings"]): string {
  const numbered = headings.map(numberedHeading);

  return numbered.join("\n");
}

interface AskCopyRequest {
  request: CopyRequest;
  feedback: string;
}

function askCopy({ request, feedback }: AskCopyRequest): Promise<EpisodeCopy> {
  const { ai, script, headings, cast } = request;
  const sections = numberedSections(headings);
  const people = describeAll(cast);
  const rooms = describeAll(vocabulary.nen);
  const emotions = COVER_MOODS.join(", ");
  const objects = COVER_OBJECTS.join(", ");
  const kit = `Nền:\n${rooms}\nCảm xúc: ${emotions}\nĐồ vật: ${objects}`;
  const system = promptText(DetectivePromptKey.System);
  const prompt = promptText(DetectivePromptKey.Copy, { sections, cast: people, vocabulary: kit, script, feedback });

  return ai.generateJson({ job: "seo", sensitivePrompt: true, maxOutputTokens: COPY_TOKENS, schema: copySchema, system, prompt });
}

/** Bộ chữ đang có của một tập cùng dữ liệu để soát hay viết lại bìa. */
export interface RewriteRequest extends CopyRequest {
  copy: EpisodeCopy;
}

/** Kết quả soát một bộ chữ: lỗi thuộc bìa và việc tiêu đề có bị chê không. */
export interface AuditDecision {
  coverProblems: string[];
  isTitleCriticized: boolean;
}

/**
 * Soát riêng phần bìa của một bộ chữ đã có; luật bìa chạy trước, đạt mới hỏi AI.
 * @param request - AI, kịch bản, đoạn, dàn vai và bộ chữ
 * @returns lỗi bìa và dấu tiêu đề bị chê
 */
export async function coverIssues({ ai, script, headings, cast, copy }: RewriteRequest): Promise<AuditDecision> {
  const ruleProblems = coverProblems(copy.bia, cast);
  if (ruleProblems.length > 0) {
    return { coverProblems: ruleProblems, isTitleCriticized: false };
  }

  const sections = numberedSections(headings);
  const problems = await reviewCover({ ai, script, sections, cast, copy });
  const ofCover = problems.filter((problem) => !isTitleProblem(problem));

  const isTitleCriticized = problems.some(isTitleProblem);

  return { coverProblems: ofCover, isTitleCriticized };
}

function isTitleProblem(problem: string): boolean {
  const hasTitlePrefix = problem.startsWith(TITLE_PROBLEM_PREFIX);

  return hasTitlePrefix;
}

/**
 * Nhờ AI viết lại phần bìa; tiêu đề, mô tả và thẻ giữ nguyên.
 * @param request - AI, kịch bản, đoạn, dàn vai và bộ chữ đang bị chê
 * @returns bộ chữ mang bìa mới, hoặc `undefined` khi hết lượt viết mà bìa vẫn lệch
 * @throws Error khi lỗi gọi AI chứ không phải bìa lệch
 */
export async function rewriteCover(request: RewriteRequest): Promise<EpisodeCopy | undefined> {
  const lastDraft = { isStillWrong: false };

  try {
    const rewritten = await askUntilValid({
      label: "Chữ bìa",
      ask: async (feedback) => {
        lastDraft.isStillWrong = false;
        const written = await askCopy({ request, feedback });

        return { ...request.copy, bia: written.bia };
      },
      check: async (copy) => {
        const { coverProblems: problems } = await coverIssues({ ...request, copy });
        lastDraft.isStillWrong = problems.length > 0;

        return problems;
      },
      repair: shortenCover,
    });

    return rewritten;
  } catch (error) {
    if (lastDraft.isStillWrong) {
      return undefined;
    }

    throw error;
  }
}

/**
 * Nhờ AI viết tiêu đề, mô tả, thẻ và chữ ảnh bìa, sửa tới khi đúng luật.
 * @param request - AI, kịch bản, đoạn và dàn vai
 * @returns bộ chữ đã đạt
 * @throws Error khi hết lượt sửa mà còn lỗi
 */
export async function writeCopy(request: CopyRequest): Promise<EpisodeCopy> {
  const { ai, script, headings, marks, cast } = request;
  const sections = numberedSections(headings);

  const copy = await askUntilValid({
    label: "Tiêu đề và mô tả",
    ask: (feedback) => askCopy({ request, feedback }),
    check: async (copy) => {
      const problems = copyProblems(copy, { marks, cast });
      if (problems.length > 0) {
        return problems;
      }

      return reviewCover({ ai, script, sections, cast, copy });
    },
    repair: shortenCover,
  });

  return copy;
}
