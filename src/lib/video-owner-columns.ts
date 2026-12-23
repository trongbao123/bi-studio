import { sql } from "drizzle-orm";
import { chapters, videos } from "@/db/schema";

/** Thể loại và kênh của bộ sở hữu video, dùng trong `select` đọc từ `videos` mà không cần nối bảng. */
export const videoOwnerColumns = {
  genre: sql<string>`(select s.genre from chapters c join series s on s.id = c.series_id where c.id = ${videos}.chapter_id)`,
  channel: sql<string>`(select s.channel from chapters c join series s on s.id = c.series_id where c.id = ${videos}.chapter_id)`,
};

/** Thể loại và kênh của bộ sở hữu chương, dùng trong `select` đọc từ `chapters`. */
export const chapterOwnerColumns = {
  genre: sql<string>`(select s.genre from series s where s.id = ${chapters}.series_id)`,
  channel: sql<string>`(select s.channel from series s where s.id = ${chapters}.series_id)`,
};
