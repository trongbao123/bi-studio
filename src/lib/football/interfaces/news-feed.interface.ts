import type { NewsLang } from "../enums/NewsLang.enum";

/** Một feed RSS; `footballOnly` = feed chuyên bóng đá, không cần lọc môn. */
export interface NewsFeed {
  id: string;
  outlet: string;
  lang: NewsLang;
  url: string;
  footballOnly: boolean;
  /** Feed đóng dấu giờ theo lô nên phải lấy ngày đăng từ trang bài. */
  batchStamped?: boolean;
}
