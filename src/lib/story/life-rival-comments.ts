import { RIVAL_COMMENT_MAX_CHARS, RIVAL_COMMENT_TOP_COUNT, RIVAL_COMMENT_NON_WORD, RIVAL_COMMENT_PHRASE_MIN_COMMENTS, RIVAL_COMMENT_PHRASE_TOP_COUNT, RIVAL_COMMENT_PHRASE_WORDS, RIVAL_COMMENT_REACTION_TERMS } from "./constants/life-rival-comment.constant";
import { RivalCommentReaction } from "./enums/RivalCommentReaction.enum";
import { hasMatch, termsPattern } from "./life-terms";

/** Một bình luận khán giả. */
export interface RivalComment {
  /** Nội dung đã cắt theo giới hạn. */
  text: string;
  /** Lượt thích; 0 khi YouTube không trả. */
  likes: number;
}

/** Cụm từ lặp ở nhiều bình luận. */
export interface RivalCommentPhrase {
  /** Cụm viết thường. */
  phrase: string;
  /** Số bình luận khác nhau chứa cụm. */
  count: number;
}

/** Số liệu của một tập bình luận. */
export interface RivalCommentStats {
  /** Tổng số bình luận. */
  total: number;
  /** Số bình luận có từng loại phản ứng (một bình luận có thể thuộc nhiều loại). */
  reactions: Record<RivalCommentReaction, number>;
  /** Cụm lặp nhiều nhất. */
  phrases: RivalCommentPhrase[];
}

/** Bình luận của một video, để chọn bình luận nổi bật toàn lượt gom. */
export interface RivalVideoComments {
  /** Video nguồn. */
  videoId: string;
  /** Bình luận của video. */
  comments: readonly RivalComment[];
}

/** Bình luận nổi bật kèm video nguồn. */
export interface RivalTopComment extends RivalComment {
  /** Video nguồn. */
  videoId: string;
}

/** Bình luận nổi bật kèm tiêu đề video nguồn để hiển thị. */
export interface RivalShownComment extends RivalTopComment {
  /** Tiêu đề video nguồn. */
  title: string;
}

/** Kết quả một lượt gom bình luận, lưu ở khoá life_rival_comments_v1. */
export interface RivalCommentsDoc extends RivalCommentStats {
  /** Thời điểm gom (ISO). */
  gatheredAt: string;
  /** Số video đã lấy được bình luận. */
  videoCount: number;
  /** Bình luận nhiều lượt thích nhất. */
  top: RivalShownComment[];
}

/** Bình luận của một video kèm tiêu đề, đầu vào của bản tổng hợp. */
export interface RivalTitledComments extends RivalVideoComments {
  /** Tiêu đề video. */
  title: string;
}

/** Biểu thức nhận ra từng loại phản ứng. */
const REACTION_PATTERNS: Readonly<Record<RivalCommentReaction, RegExp>> = {
  [RivalCommentReaction.OUTRAGE]: termsPattern(RIVAL_COMMENT_REACTION_TERMS[RivalCommentReaction.OUTRAGE]),
  [RivalCommentReaction.PITY]: termsPattern(RIVAL_COMMENT_REACTION_TERMS[RivalCommentReaction.PITY]),
  [RivalCommentReaction.KARMA]: termsPattern(RIVAL_COMMENT_REACTION_TERMS[RivalCommentReaction.KARMA]),
  [RivalCommentReaction.LESSON]: termsPattern(RIVAL_COMMENT_REACTION_TERMS[RivalCommentReaction.LESSON]),
};

/** Các loại phản ứng theo thứ tự cố định. */
const REACTIONS = Object.values(RivalCommentReaction);

/** Một mục JSON yt-dlp trả cho một bình luận. */
interface RawComment {
  /** Nội dung bình luận. */
  text?: unknown;
  /** Lượt thích. */
  like_count?: unknown;
}

/** Mục có phải đối tượng JSON không. */
function isRawComment(value: unknown): value is RawComment {
  return typeof value === "object" && value !== null;
}

/** Đổi một mục JSON thành bình luận; rỗng hoặc sai kiểu trả null. */
function toComment(rawEntry: unknown): RivalComment | null {
  if (!isRawComment(rawEntry) || typeof rawEntry.text !== "string") {
    return null;
  }

  const text = rawEntry.text.trim().normalize("NFC").slice(0, RIVAL_COMMENT_MAX_CHARS);
  if (!text) {
    return null;
  }

  const likes = typeof rawEntry.like_count === "number" ? rawEntry.like_count : 0;

  return { text, likes };
}

/** Đọc đầu ra `--print` của yt-dlp thành danh sách bình luận; "NA", rỗng hoặc sai định dạng trả mảng rỗng. */
export function parseRivalComments(stdout: string): RivalComment[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const comments = parsed.map(toComment);

  return comments.filter((comment): comment is RivalComment => comment !== null);
}

/** Các từ viết thường của một bình luận. */
function wordsOf(text: string): string[] {
  const spaced = text.toLowerCase().replace(RIVAL_COMMENT_NON_WORD, " ");
  const words = spaced.trim().split(" ");

  return words.filter(Boolean);
}

/** Các cụm liền nhau đủ số từ, mỗi cụm một lần trong một bình luận; cụm lặp cùng một từ bị bỏ. */
function phrasesOf(text: string): Set<string> {
  const words = wordsOf(text);
  const lastStart = words.length - RIVAL_COMMENT_PHRASE_WORDS;
  const windowCount = Math.max(lastStart + 1, 0);
  const windowAt = (start: number): string[] => words.slice(start, start + RIVAL_COMMENT_PHRASE_WORDS);
  const windows = Array.from({ length: windowCount }, (_unused, start) => windowAt(start));
  const distinct = windows.filter(window => new Set(window).size > 1);
  const phrases = distinct.map(window => window.join(" "));

  return new Set(phrases);
}

/** Số bình luận khác nhau chứa từng cụm. */
function phraseCounts(comments: readonly RivalComment[]): Map<string, number> {
  const counts = new Map<string, number>();
  const perComment = comments.map(comment => phrasesOf(comment.text));
  const countPhrase = (phrase: string): void => {
    counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
  };
  perComment.forEach(phrases => phrases.forEach(countPhrase));

  return counts;
}

/** Cụm lặp ở ít nhất RIVAL_COMMENT_PHRASE_MIN_COMMENTS bình luận, nhiều nhất trước, cắt theo giới hạn. */
function repeatedPhrases(comments: readonly RivalComment[]): RivalCommentPhrase[] {
  const counts = phraseCounts(comments);
  const repeated = [...counts.entries()].filter(([, count]) => count >= RIVAL_COMMENT_PHRASE_MIN_COMMENTS);
  const mostFirst = repeated.sort(([leftPhrase, left], [rightPhrase, right]) => right - left || leftPhrase.localeCompare(rightPhrase));
  const top = mostFirst.slice(0, RIVAL_COMMENT_PHRASE_TOP_COUNT);

  return top.map(([phrase, count]) => ({ phrase, count }));
}

/** Các loại phản ứng có trong một bình luận. */
function reactionsOf(comment: RivalComment): RivalCommentReaction[] {
  return REACTIONS.filter(reaction => hasMatch(comment.text, REACTION_PATTERNS[reaction]));
}

/** Số bình luận có từng loại phản ứng. */
function countReactions(comments: readonly RivalComment[]): Record<RivalCommentReaction, number> {
  const reactions = { OUTRAGE: 0, PITY: 0, KARMA: 0, LESSON: 0 };
  comments.flatMap(reactionsOf).forEach(reaction => {
    reactions[reaction] += 1;
  });

  return reactions;
}

/** Thống kê phản ứng và cụm lặp của một tập bình luận. */
export function analyzeRivalComments(comments: readonly RivalComment[]): RivalCommentStats {
  return { total: comments.length, reactions: countReactions(comments), phrases: repeatedPhrases(comments) };
}

/** Bình luận nhiều lượt thích nhất trên mọi video, kèm video nguồn. */
export function topRivalComments(videos: readonly RivalVideoComments[], limit: number): RivalTopComment[] {
  const all = videos.flatMap(({ videoId, comments }) => comments.map(comment => ({ videoId, ...comment })));
  const mostLiked = all.sort((left, right) => right.likes - left.likes);

  return mostLiked.slice(0, limit);
}

/** Tổng hợp bình luận của mọi video đã gom thành bản lưu: thống kê chung và bình luận nổi bật kèm tiêu đề. */
export function buildRivalCommentsDoc(videos: readonly RivalTitledComments[], gatheredAt: string): RivalCommentsDoc {
  const all = videos.flatMap(video => video.comments);
  const stats = analyzeRivalComments(all);
  const titleEntries = videos.map((video): [string, string] => [video.videoId, video.title]);
  const titles = new Map(titleEntries);
  const mostLiked = topRivalComments(videos, RIVAL_COMMENT_TOP_COUNT);
  const top = mostLiked.map(comment => ({ ...comment, title: titles.get(comment.videoId) ?? "" }));
  const videoCount = videos.filter(video => video.comments.length > 0).length;

  return { gatheredAt, videoCount, ...stats, top };
}
