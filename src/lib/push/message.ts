/** Nội dung một thông báo Web Push — `url` là đường dẫn tương đối trong app (SW mở/focus đúng trang). */
export type PushMessage = { title: string; body: string; url: string };

const DEFAULT_TITLE = "Bi-Studio";
const HOME_URL = "/";
const MAX_TITLE_LENGTH = 80;
const MAX_BODY_LENGTH = 240;
const HTML_ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };

const stripTags = (html: string) => html.replace(/<[^>]*>/g, "");
// `&amp;` giải mã SAU CÙNG để "&amp;lt;" ra "&lt;" chứ không thành "<".
const decodeEntities = (s: string) => s.replace(/&(lt|gt|quot|#39);/g, (e) => HTML_ENTITIES[e]).replace(/&amp;/g, "&");
const truncate = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1)}…`);

function toPlainLines(html: string): string[] {
  return decodeEntities(stripTags(html))
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Đường dẫn của link đầu tiên thuộc `webUrl`; không có thì về trang chủ. */
function internalPath(lines: string[], webUrl: string): string {
  const prefix = webUrl.replace(/\/+$/, "");
  for (const line of lines) {
    const start = line.indexOf(`${prefix}/`);
    if (start < 0) continue;
    const link = line.slice(start).split(/\s/)[0];
    return link.slice(prefix.length) || HOME_URL;
  }
  return HOME_URL;
}

const isLinkOnlyLine = (line: string) => /^(👉\s*)?https?:\/\/\S+$/.test(line);

/** Chuyển tin Telegram (HTML) sang thông báo push thuần chữ: dòng đầu = tiêu đề, phần còn lại = nội dung, link app = nơi mở. */
export function toPushMessage(telegramHtml: string, webUrl: string): PushMessage {
  const lines = toPlainLines(telegramHtml);
  const [first, ...rest] = lines;
  const bodyLines = rest.filter((line) => !isLinkOnlyLine(line));
  return {
    title: truncate(first ?? DEFAULT_TITLE, MAX_TITLE_LENGTH),
    body: truncate(bodyLines.join("\n"), MAX_BODY_LENGTH),
    url: internalPath(lines, webUrl),
  };
}
