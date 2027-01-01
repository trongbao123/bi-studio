/** Hỏng đủ số lượt này thì bỏ cuốn đó, sang cuốn sau. */
export const MAX_BOOK_FAILURES = 3;

/** AI hoặc mạng hỏng thì kiên nhẫn hơn: 8 lượt liền, khoảng 4 ngày, không tiến thêm mới bỏ. */
export const MAX_BOOK_STALLS = 8;

/** Một cuốn trinh thám đã hết bản quyền. */
export interface Book {
  /** Mã cố định, dùng làm khoá cất bản viết dở. */
  key: string;
  /** Tên tiếng Việt. */
  title: string;
  /** Tên trên bản tiếng Anh. */
  originalTitle: string;
  /** Tác giả. */
  author: string;
  /** Năm ra đời. */
  year: number;
  /** Mã sách ở Project Gutenberg. */
  gutenbergId: number;
}

/** Phần sổ theo dõi cần để chọn sách. */
export interface DraftRecord {
  /** Số lượt viết không đạt luật. */
  failures: number;
  /** Số lượt liền không tiến thêm vì AI hoặc mạng hỏng. */
  stalls?: number;
  /** Lý do hỏng của lượt gần nhất, chỉ nằm trong DB. */
  lastError?: string;
  /** Chương đã tạo từ cuốn này; có giá trị là đã xong. */
  chapterId?: number;
}

/** Sổ theo dõi theo mã sách. */
export type DraftRecords = Readonly<Record<string, DraftRecord | undefined>>;

/** Hàng sách, viết từ trên xuống; tên quen với người Việt đứng trước, Holmes xen với tác giả khác. */
export const BOOKS: readonly Book[] = [
  { key: "cho-san-baskerville", title: "Con Chó Săn Của Dòng Họ Baskerville", originalTitle: "The Hound of the Baskervilles", author: "Arthur Conan Doyle", year: 1902, gutenbergId: 2852 },
  { key: "lupin-dau-holmes", title: "Arsène Lupin Đối Đầu Herlock Sholmes", originalTitle: "Arsène Lupin versus Herlock Sholmes", author: "Maurice Leblanc", year: 1908, gutenbergId: 40203 },
  { key: "dau-bo-tu", title: "Dấu Bộ Tứ", originalTitle: "The Sign of the Four", author: "Arthur Conan Doyle", year: 1890, gutenbergId: 2097 },
  { key: "bi-an-pho-bow", title: "Bí Ẩn Phố Bow", originalTitle: "The Big Bow Mystery", author: "Israel Zangwill", year: 1892, gutenbergId: 28164 },
  { key: "chiec-nhan-tinh-co", title: "Chiếc Nhẫn Tình Cờ", originalTitle: "A Study in Scarlet", author: "Arthur Conan Doyle", year: 1887, gutenbergId: 244 },
  { key: "cay-kim-rong", title: "Cây Kim Rỗng", originalTitle: "The Hollow Needle", author: "Maurice Leblanc", year: 1909, gutenbergId: 4017 },
  { key: "thung-lung-khung-khiep", title: "Thung Lũng Khủng Khiếp", originalTitle: "The Valley of Fear", author: "Arthur Conan Doyle", year: 1915, gutenbergId: 3289 },
  { key: "dau-tay-do", title: "Dấu Tay Đỏ", originalTitle: "The Red Thumb Mark", author: "R. Austin Freeman", year: 1907, gutenbergId: 11128 },
  { key: "nha-so-31", title: "Bí Ẩn Nhà Số 31", originalTitle: "The Mystery of 31 New Inn", author: "R. Austin Freeman", year: 1912, gutenbergId: 12187 },
];

function isOpen({ key }: Book, records: DraftRecords): boolean {
  const { failures = 0, stalls = 0, chapterId } = records[key] ?? {};
  const isGivenUp = failures >= MAX_BOOK_FAILURES || stalls >= MAX_BOOK_STALLS;

  return chapterId === undefined && !isGivenUp;
}

/**
 * Chọn cuốn để viết: cuốn đầu tiên trên hàng chưa xong và chưa hỏng quá số lượt.
 * @param records - sổ theo dõi
 * @returns cuốn sách, hoặc null khi đã hết sách
 */
export function pickBook(records: DraftRecords): Book | null {
  return BOOKS.find((book) => isOpen(book, records)) ?? null;
}

/**
 * Cuốn sẽ kể ở tập sau, để lời kết hẹn đúng.
 * @param book - cuốn đang viết
 * @param records - sổ theo dõi
 * @returns cuốn kế tiếp còn viết được, hoặc null
 */
export function bookAfter(book: Book, records: DraftRecords): Book | null {
  return BOOKS.find((candidate) => candidate.key !== book.key && isOpen(candidate, records)) ?? null;
}
