import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { chapters } from "@/db/schema";

/**
 * `factcheck:` nhận id chương ("123") hoặc "<id bộ>/<số đề tài>" ("2/1") — không cần tra id chương trong DB.
 * @param ref - tham số lệnh
 * @returns cách tra chương, null khi không hiểu
 */
export function parseChapterRef(ref: string): { chapterId: number } | { seriesId: number; number: number } | null {
  const text = ref.trim();
  const pair = /^(\d+)\/(\d+)$/.exec(text);
  if (pair) {
    return { seriesId: Number(pair[1]), number: Number(pair[2]) };
  }

  const isChapterId = /^\d+$/.test(text);

  return isChapterId ? { chapterId: Number(ref) } : null;
}

/**
 * Id chương của một tham số `factcheck:`.
 * @param ref - id chương hoặc "<id bộ>/<số đề tài>"
 * @returns id chương
 * @throws Error khi không hiểu tham số hoặc bộ không có đề tài đó
 */
export async function resolveChapterId(ref: string): Promise<number> {
  const parsed = parseChapterRef(ref);
  if (!parsed) {
    throw new Error(`factcheck: không hiểu "${ref}" — dùng id chương hoặc <id bộ>/<số đề tài>`);
  }

  if ("chapterId" in parsed) {
    return parsed.chapterId;
  }

  const sameTopic = and(eq(chapters.seriesId, parsed.seriesId), eq(chapters.number, parsed.number));
  const [row] = await db().select({ id: chapters.id }).from(chapters).where(sameTopic);
  if (!row) {
    throw new Error(`factcheck: bộ #${parsed.seriesId} không có đề tài số ${parsed.number}`);
  }

  return row.id;
}
