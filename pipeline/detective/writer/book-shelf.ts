/** Hỏng đủ số lượt này thì bỏ cuốn đó, sang cuốn sau. */
export const MAX_BOOK_FAILURES = 3;

/** AI hoặc mạng hỏng thì kiên nhẫn hơn: 8 lượt liền, khoảng 4 ngày, không tiến thêm mới bỏ. */
export const MAX_BOOK_STALLS = 8;

/** Một vụ nằm trong tuyển tập, tìm theo dòng tên vụ của bản tiếng Anh. */
export interface StoryRange {
  /** Dòng tên của vụ này. */
  from: string;
  /** Dòng tên của vụ kế; bỏ trống là tới hết sách. */
  until?: string;
}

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
  /** Chỉ kể vụ này của tuyển tập. */
  story?: StoryRange;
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
  { key: "hoi-toc-do", title: "Hội Tóc Đỏ", originalTitle: "The Red-Headed League", author: "Arthur Conan Doyle", year: 1891, gutenbergId: 1661, story: { from: "II. THE RED-HEADED LEAGUE", until: "III. A CASE OF IDENTITY" } },
  { key: "bong-ma-nha-hat", title: "Bóng Ma Trong Nhà Hát", originalTitle: "The Phantom of the Opera", author: "Gaston Leroux", year: 1910, gutenbergId: 175 },
  { key: "hinh-nhan-nhay-mua", title: "Những Hình Nhân Nhảy Múa", originalTitle: "The Adventure of the Dancing Men", author: "Arthur Conan Doyle", year: 1903, gutenbergId: 108, story: { from: "THE ADVENTURE OF THE DANCING MEN", until: "THE ADVENTURE OF THE SOLITARY CYCLIST" } },
  { key: "jekyll-va-hyde", title: "Bác Sĩ Jekyll Và Ông Hyde", originalTitle: "The Strange Case of Dr. Jekyll and Mr. Hyde", author: "Robert Louis Stevenson", year: 1886, gutenbergId: 43 },
  { key: "ban-chan-quy", title: "Bàn Chân Quỷ", originalTitle: "The Adventure of the Devil's Foot", author: "Arthur Conan Doyle", year: 1910, gutenbergId: 2350, story: { from: "The Adventure of the Devil’s Foot", until: "The Adventure of the Red Circle" } },
  { key: "nut-chai-pha-le", title: "Cái Nút Chai Pha Lê", originalTitle: "The Crystal Stopper", author: "Maurice Leblanc", year: 1912, gutenbergId: 1563 },
  { key: "ngon-lua-bac", title: "Ngọn Lửa Bạc", originalTitle: "Silver Blaze", author: "Arthur Conan Doyle", year: 1892, gutenbergId: 834, story: { from: "I. Silver Blaze", until: "II. The Adventure of the Cardboard Box" } },
  { key: "nguoi-khach-tro", title: "Người Khách Trọ", originalTitle: "The Lodger", author: "Marie Belloc Lowndes", year: 1913, gutenbergId: 2014 },
  { key: "nguoi-moi-tre", title: "Người Đàn Ông Môi Trề", originalTitle: "The Man with the Twisted Lip", author: "Arthur Conan Doyle", year: 1891, gutenbergId: 1661, story: { from: "VI. THE MAN WITH THE TWISTED LIP", until: "VII. THE ADVENTURE OF THE BLUE CARBUNCLE" } },
  { key: "ngoi-nha-do", title: "Bí Ẩn Ngôi Nhà Đỏ", originalTitle: "The Red House Mystery", author: "A. A. Milne", year: 1922, gutenbergId: 1872 },
  { key: "nha-cay-de-do", title: "Bí Ẩn Nhà Cây Dẻ Đỏ", originalTitle: "The Adventure of the Copper Beeches", author: "Arthur Conan Doyle", year: 1892, gutenbergId: 1661, story: { from: "XII. THE ADVENTURE OF THE COPPER BEECHES" } },
  { key: "ba-muoi-chin-bac-thang", title: "Ba Mươi Chín Bậc Thang", originalTitle: "The Thirty-Nine Steps", author: "John Buchan", year: 1915, gutenbergId: 558 },
  { key: "hiep-uoc-hai-quan", title: "Bản Hiệp Ước Hải Quân", originalTitle: "The Naval Treaty", author: "Arthur Conan Doyle", year: 1893, gutenbergId: 834, story: { from: "XI. The Naval Treaty", until: "XII. The Final Problem" } },
  { key: "sieu-trom-lupin", title: "Siêu Trộm Arsène Lupin", originalTitle: "Arsène Lupin", author: "Maurice Leblanc", year: 1909, gutenbergId: 4014 },
  { key: "nha-thau-norwood", title: "Nhà Thầu Khoán Ở Norwood", originalTitle: "The Adventure of the Norwood Builder", author: "Arthur Conan Doyle", year: 1903, gutenbergId: 108, story: { from: "THE ADVENTURE OF THE NORWOOD BUILDER", until: "THE ADVENTURE OF THE DANCING MEN" } },
  { key: "co-xe-ngua-dem", title: "Bí Ẩn Cỗ Xe Ngựa Đêm", originalTitle: "The Mystery of a Hansom Cab", author: "Fergus Hume", year: 1886, gutenbergId: 4223 },
  { key: "thung-lung-boscombe", title: "Bí Ẩn Thung Lũng Boscombe", originalTitle: "The Boscombe Valley Mystery", author: "Arthur Conan Doyle", year: 1891, gutenbergId: 1661, story: { from: "IV. THE BOSCOMBE VALLEY MYSTERY", until: "V. THE FIVE ORANGE PIPS" } },
  { key: "vu-an-cuoi-cua-trent", title: "Vụ Án Cuối Cùng Của Trent", originalTitle: "Trent's Last Case", author: "E. C. Bentley", year: 1913, gutenbergId: 2568 },
  { key: "ban-ve-tau-ngam", title: "Bản Vẽ Tàu Ngầm Bị Đánh Cắp", originalTitle: "The Adventure of the Bruce-Partington Plans", author: "Arthur Conan Doyle", year: 1908, gutenbergId: 2350, story: { from: "The Adventure of the Bruce-Partington Plans", until: "The Adventure of the Devil’s Foot" } },
  { key: "biet-thu-hoa-hong", title: "Án Mạng Ở Biệt Thự Hoa Hồng", originalTitle: "At the Villa Rose", author: "A. E. W. Mason", year: 1910, gutenbergId: 4745 },
  { key: "truong-tu-vien", title: "Mất Tích Ở Trường Tu Viện", originalTitle: "The Adventure of the Priory School", author: "Arthur Conan Doyle", year: 1904, gutenbergId: 108, story: { from: "THE ADVENTURE OF THE PRIORY SCHOOL", until: "THE ADVENTURE OF BLACK PETER" } },
  { key: "hoa-thuy-tien-vang", title: "Bí Ẩn Hoa Thủy Tiên Vàng", originalTitle: "The Daffodil Mystery", author: "Edgar Wallace", year: 1920, gutenbergId: 20912 },
  { key: "cap-kinh-gong-vang", title: "Cặp Kính Gọng Vàng", originalTitle: "The Adventure of the Golden Pince-Nez", author: "Arthur Conan Doyle", year: 1904, gutenbergId: 108, story: { from: "THE ADVENTURE OF THE GOLDEN PINCE-NEZ", until: "THE ADVENTURE OF THE MISSING THREE-QUARTER" } },
  { key: "trang-vien-abbey", title: "Án Mạng Ở Trang Viên Abbey", originalTitle: "The Adventure of the Abbey Grange", author: "Arthur Conan Doyle", year: 1904, gutenbergId: 108, story: { from: "THE ADVENTURE OF THE ABBEY GRANGE", until: "THE ADVENTURE OF THE SECOND STAIN" } },
  { key: "nha-wisteria", title: "Bí Ẩn Nhà Wisteria", originalTitle: "The Adventure of Wisteria Lodge", author: "Arthur Conan Doyle", year: 1908, gutenbergId: 2350, story: { from: "The Adventure of Wisteria Lodge", until: "The Adventure of the Bruce-Partington Plans" } },
  { key: "vuong-mien-ngoc", title: "Chiếc Vương Miện Gắn Ngọc", originalTitle: "The Adventure of the Beryl Coronet", author: "Arthur Conan Doyle", year: 1892, gutenbergId: 1661, story: { from: "XI. THE ADVENTURE OF THE BERYL CORONET", until: "XII. THE ADVENTURE OF THE COPPER BEECHES" } },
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
