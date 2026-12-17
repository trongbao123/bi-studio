import { RivalCommentReaction } from "../enums/RivalCommentReaction.enum";

/** Khoá app_settings: bình luận khán giả của các video đối thủ đã đo lần gần nhất. */
export const RIVAL_COMMENTS_KEY = "life_rival_comments_v1";

/** Số bình luận tối đa lấy cho mỗi video (xếp theo nổi bật). */
export const RIVAL_COMMENTS_PER_VIDEO = 100;

/** Tham số yt-dlp: tối đa 100 bình luận gốc, không lấy trả lời, xếp theo nổi bật. */
export const RIVAL_COMMENT_EXTRACTOR_ARGS = `youtube:max_comments=${RIVAL_COMMENTS_PER_VIDEO},${RIVAL_COMMENTS_PER_VIDEO},0,0;comment_sort=top`;

/** Mẫu in của yt-dlp: chỉ chữ và lượt thích của từng bình luận, một dòng JSON. */
export const RIVAL_COMMENT_PRINT_TEMPLATE = "%(comments.:.{text,like_count})j";

/** Số ký tự tối đa giữ lại của một bình luận. */
export const RIVAL_COMMENT_MAX_CHARS = 400;

/** Số bình luận nhiều lượt thích nhất giữ lại để hiển thị. */
export const RIVAL_COMMENT_TOP_COUNT = 12;

/** Số từ của một cụm lặp. */
export const RIVAL_COMMENT_PHRASE_WORDS = 3;

/** Cụm phải lặp ở ít nhất ngần này bình luận khác nhau mới được nêu. */
export const RIVAL_COMMENT_PHRASE_MIN_COMMENTS = 3;

/** Số cụm lặp nhiều nhất giữ lại. */
export const RIVAL_COMMENT_PHRASE_TOP_COUNT = 15;

/** Ký tự không phải chữ hoặc số, dùng để tách từ khi tìm cụm lặp. */
export const RIVAL_COMMENT_NON_WORD = /[^\p{L}\p{N}]+/gu;

/** Nhãn tiếng Việt của từng loại phản ứng. */
export const RIVAL_COMMENT_REACTION_LABELS: Readonly<Record<RivalCommentReaction, string>> = {
  [RivalCommentReaction.OUTRAGE]: "Bực, phẫn nộ",
  [RivalCommentReaction.PITY]: "Xót xa, thương",
  [RivalCommentReaction.KARMA]: "Quả báo, nhân quả",
  [RivalCommentReaction.LESSON]: "Bài học, nhắn nhủ",
};

/** Từ nhận ra từng loại phản ứng trong bình luận. */
export const RIVAL_COMMENT_REACTION_TERMS: Readonly<Record<RivalCommentReaction, readonly string[]>> = {
  [RivalCommentReaction.OUTRAGE]: ["phẫn nộ", "bực", "bực mình", "tức", "tức giận", "giận", "căm", "căm phẫn", "bức xúc", "ức chế", "uất ức", "điên tiết"],
  [RivalCommentReaction.PITY]: ["xót xa", "xót", "thương", "tội nghiệp", "đau lòng", "thương tâm", "nghẹn ngào", "rơi nước mắt"],
  [RivalCommentReaction.KARMA]: ["quả báo", "nhân quả", "báo ứng", "đáng đời", "ác giả ác báo", "gieo nhân", "trời không tha", "trả giá"],
  [RivalCommentReaction.LESSON]: ["bài học", "nhận ra", "hối hận", "thức tỉnh", "mong", "hy vọng", "rút kinh nghiệm"],
};
