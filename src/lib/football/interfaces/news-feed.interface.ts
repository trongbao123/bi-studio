import type { NewsLang } from "../enums/NewsLang.enum";

/** Một feed RSS; `footballOnly` = feed chuyên bóng đá, không cần lọc môn. */
export interface NewsFeed {
  id: string;
  outlet: string;
  lang: NewsLang;
  url: string;
  footballOnly: boolean;
}
