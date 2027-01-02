import { decodeEntities } from "@/lib/football/feed-text";

const HIDDEN_BLOCKS = /<!--[\s\S]*?-->|<(script|style|nav|aside|header|footer|figure|noscript)\b[\s\S]*?<\/\1>/gi;
const RELATED_BLOCK = /<(div|section|ul)\b[^>]*(?:class|id)="[^"]*(?<![a-z])(?:related|relate|lien-quan|advert(?:s|isement)?|banners?|menus?|comments?)(?![a-z])[^"]*"[^>]*>[\s\S]*?<\/\1>/gi;
const PARAGRAPH = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
const TAG = /<[^>]*>/g;
const MIN_PARAGRAPH_CHARS = 40;

/**
 * Rút các đoạn văn của bài báo, bỏ menu, quảng cáo và bài liên quan. Chữ lấy ra là dữ liệu không tin cậy.
 * @param html - trang bài báo
 * @returns các đoạn văn theo thứ tự
 */
export function articleParagraphs(html: string): string[] {
  const visible = html.replace(HIDDEN_BLOCKS, " ").replace(RELATED_BLOCK, " ");
  const paragraphs = Array.from(visible.matchAll(PARAGRAPH), ([, inner]) => {
    const plain = decodeEntities(inner.replace(TAG, " "));

    return plain.replace(/\s+/g, " ").trim();
  });

  return paragraphs.filter((paragraph) => paragraph.length >= MIN_PARAGRAPH_CHARS);
}
