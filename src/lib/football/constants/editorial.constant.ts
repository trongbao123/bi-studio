/** Thẻ mở khối dữ liệu báo trong prompt. */
export const DATA_OPEN = "<du-lieu-bao>";
/** Thẻ đóng khối dữ liệu báo. */
export const DATA_CLOSE = "</du-lieu-bao>";
/** Số tin tối đa sau biên tập. */
export const MAX_PICKS = 12;
/** Số tin mong muốn tối thiểu; ít hơn mà có quyết định bị loại thì biên tập lại. */
export const TARGET_MIN_PICKS = 8;
/** Câu trích ngắn hơn ngần này từ không tính là dẫn chứng. */
export const MIN_QUOTE_WORDS = 5;
/** Trần lượt AI biên tập mỗi bản. */
export const EDITORIAL_MAX_CALLS = 2;
/** Chỗ cho câu trả lời biên tập, gồm phần suy nghĩ của model. */
export const EDITORIAL_MAX_OUTPUT_TOKENS = 32_000;
/** Cách nói cho biết một việc chuyển nhượng đã hoàn tất. */
export const DONE_WORDS: readonly string[] = [
  "công bố", "chính thức", "đã ký", "ký hợp đồng", "gia nhập", "hoàn tất", "announced?", "announces", "confirms?", "confirmed", "signs", "signed", "re-signs",
  "re-signed", "joins", "joined", "completed?", "completes",
];
/** Cách nói đồn đoán hoặc phủ định; có trong câu trích thì không được coi là đã xong. */
export const UNSETTLED_WORDS: readonly string[] = [
  "có thể", "cân nhắc", "đàm phán", "theo đuổi", "quan tâm", "muốn", "sắp", "dự kiến", "tin đồn", "chưa", "không", "đề nghị", "hy vọng", "may", "could", "might",
  "reportedly", "considering", "consider", "talks", "interest", "target", "wants?", "set to", "not", "hope", "linked", "expected", "yet",
];
/** Cách nói cho biết câu đang kể chuyện chuyển nhượng. */
export const TRANSFER_TITLE_WORDS: readonly string[] = [
  "chiêu mộ", "chuyển nhượng", "gia nhập", "ký hợp đồng", "tân binh", "transfer", "signing", "signs?", "signed", "bid", "loan", "move for",
];
/** Cách nói cho biết việc còn đang được đồn hay cân nhắc, kể cả ngoài chuyển nhượng. */
export const SPECULATION_WORDS: readonly string[] = [
  "cân nhắc", "được cho là", "tin đồn", "xem xét", "có khả năng", "considering", "reportedly", "weighing", "rumou?r(?:s|ed)?",
];
/** Cách nói trong tít cho biết tin toà án. */
export const COURT_WORDS: readonly string[] = [
  "tòa", "toà", "kết án", "tuyên án", "phán quyết", "bản án", "ra tòa", "ra toà", "court", "sentenced?", "sentences", "convicted", "guilty", "verdict", "trial",
];
