import { MAX_FAILURES, MAX_STALLS, MIN_ARTICLES, MIN_SITES } from "./constants/true-life.constant";
import { siteOf } from "./article-site";
import trueStories from "./true-stories.json";

/** Một chuyện có thật chờ viết. */
export interface TrueStory {
  /** Mã chuyện, không trùng. */
  key: string;
  /** Tên chuyện. */
  title: string;
  /** Tóm tắt ngắn để người viết biết trọng tâm. */
  summary: string;
  /** Địa chỉ https của các bài báo. */
  sources: readonly string[];
  /** Lưu ý bắt buộc khi kể. */
  cautions: string;
}

/** Phần sổ theo dõi mà việc chọn chuyện cần đọc. */
export interface ShelfRecord {
  /** Số lần hỏng nội dung. */
  failures?: number;
  /** Số lượt liền không tiến được vì hạ tầng. */
  stalls?: number;
  /** Mã chương đã cất. */
  chapterId?: number;
}

interface ShelfState {
  stories: readonly TrueStory[];
  records: Record<string, ShelfRecord>;
}

/** Kệ chuyện có thật, viết theo thứ tự. */
export const TRUE_STORIES: readonly TrueStory[] = trueStories;

const HTTPS_PROTOCOL = "https:";

function storyProblems({ key, sources, cautions }: TrueStory): string[] {
  const addresses = sources.map((source) => URL.parse(source));
  const isHttps = addresses.every((address) => address?.protocol === HTTPS_PROTOCOL);
  const hostSites = addresses.map((address) => siteOf(address?.hostname ?? ""));
  const sites = new Set(hostSites);
  const problems: string[] = [];
  if (sources.length < MIN_ARTICLES) {
    problems.push(`${key}: cần ít nhất ${MIN_ARTICLES} bài.`);
  }
  if (sites.size < MIN_SITES) {
    problems.push(`${key}: cần ít nhất ${MIN_SITES} trang khác nhau.`);
  }
  if (!isHttps) {
    problems.push(`${key}: chỉ nhận địa chỉ https.`);
  }
  if (!cautions.trim()) {
    problems.push(`${key}: thiếu lưu ý khi kể.`);
  }

  return problems;
}

/**
 * Kiểm kệ chuyện trước khi dùng.
 * @param stories - kệ chuyện
 * @returns lỗi của kệ, rỗng khi dùng được
 */
export function shelfProblems(stories: readonly TrueStory[]): string[] {
  const keys = stories.map(({ key }) => key);
  const repeated = keys.filter((key, index) => keys.indexOf(key) !== index).map((key) => `${key}: mã trùng.`);

  return [...stories.flatMap(storyProblems), ...repeated];
}

/**
 * Chuyện đã hỏng đủ số lượt để máy bỏ qua.
 * @param record - sổ theo dõi của chuyện
 * @returns true khi bỏ qua
 */
export function isAbandoned(record: ShelfRecord = {}): boolean {
  const { failures = 0, stalls = 0 } = record;
  const isGivenUp = failures >= MAX_FAILURES || stalls >= MAX_STALLS;

  return isGivenUp;
}

/**
 * Chọn chuyện kế chưa viết và chưa bị bỏ qua.
 * @param shelf - kệ chuyện theo thứ tự và sổ theo dõi theo mã chuyện
 * @returns chuyện kế, hoặc null khi hết
 */
export function pickStory({ stories, records }: ShelfState): TrueStory | null {
  const isOpen = ({ key }: TrueStory) => {
    const record: ShelfRecord | undefined = records[key];
    const isStored = record?.chapterId !== undefined;

    return !isStored && !isAbandoned(record);
  };

  return stories.find(isOpen) ?? null;
}
