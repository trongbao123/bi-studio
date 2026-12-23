import { DATA_CLOSE, DATA_OPEN } from "./constants/editorial.constant";
import { stripScores } from "./dossier-scores";
import type { FootballStory, IdentifiedArticle } from "./stories";

const LINK = /(?:https?:\/\/|www\.)\S+|(?<![\p{L}\p{N}])[\w-]+(?:\.[\w-]+)*\.(?:vn|com|net|org|uk)\/\S*/giu;
const DOUBLE_QUOTES = /[“”„«»]/g;
const SINGLE_QUOTES = /[‘’‚]/g;
const EDGE_MARKS = /^["'\s]+|["'\s.…]+$/g;

function sanitize(text: string): string {
  const unlinked = text.replace(LINK, "");
  const untagged = unlinked.replaceAll("<", "‹").replaceAll(">", "›");

  return untagged.replace(/\s+/g, " ").trim();
}

/** Chữ của một bài đúng như prompt nhìn thấy: đã gỡ tỉ số, đường dẫn và dấu thẻ. */
export function articleText({ title, summary, body }: IdentifiedArticle): string {
  const headline = stripScores(title);
  const detail = stripScores(body || summary);
  const stop = /[.?!…]$/.test(headline) ? "" : ".";

  return sanitize(`${headline}${stop} ${detail}`);
}

/** Đưa câu trích và bài về cùng dạng Unicode, dấu nháy và khoảng trắng để so. */
export function normalizeQuoteText(text: string): string {
  const composed = text.normalize("NFC");
  const quoted = composed.replace(DOUBLE_QUOTES, '"').replace(SINGLE_QUOTES, "'");

  return quoted.replace(/\s+/g, " ").trim();
}

/** Câu trích đã chuẩn hoá và bỏ dấu nháy, dấu chấm bao ngoài. */
export function normalizeQuote(quote: string): string {
  return normalizeQuoteText(quote).replace(EDGE_MARKS, "");
}

function storyBlock({ id, outlets, articles, earlier }: FootballStory): string {
  const outletList = outlets.join(", ");
  const heading = `Mã tin: ${id} (báo đưa: ${outletList})`;
  const earlierTitle = earlier ? sanitize(stripScores(earlier.title)) : "";
  const hint = earlier ? [`Có thể trùng bản trước: ${earlierTitle}`] : [];
  const reports = articles.map((article) => `[${article.id}] ${article.outlet}: ${articleText(article)}`);
  const lines = [heading, ...hint, ...reports];

  return lines.join("\n");
}

/** Hồ sơ cho prompt: dữ liệu báo không tin cậy được bọc trong một khối, không có URL. */
export function footballDataBlock(stories: FootballStory[]): string {
  const blocks = stories.map(storyBlock);
  const data = blocks.join("\n\n");

  return `${DATA_OPEN}\n${data}\n${DATA_CLOSE}`;
}
