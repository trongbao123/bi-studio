import { ElementStack, HTML_TAG, tagName } from "./html-elements";

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…",
};
const COMBINING_MARKS: Readonly<Record<string, string>> = {
  grave: "\u0300", acute: "\u0301", circ: "\u0302", tilde: "\u0303", uml: "\u0308", ring: "\u030a", cedil: "\u0327",
};
const ENTITY = /&(#x[\da-f]+|#\d+|[a-z]+);/gi;
const ACCENTED_ENTITY = /^([a-z])(grave|acute|circ|tilde|uml|ring|cedil)$/i;
const MAX_CODE_POINT = 0x10ffff;
const MAX_UNWRAP_ROUNDS = 3;
const HEX_RADIX = 16;
const DECIMAL_RADIX = 10;
const COMPOSED_FORM = "NFC";

const DROPPED_BLOCKS = [/<!--[\s\S]*?(?:-->|$)/g, /<(script|style|noscript|template|iframe|svg)\b[\s\S]*?(?:<\/\1\s*>|$)/gi];
const HIDDEN_MARKS = [
  /\shidden(?=[\s=/>])/i,
  /display\s*:\s*none/i,
  /visibility\s*:\s*hidden/i,
  /font-size\s*:\s*0(?![.\d])/i,
  /opacity\s*:\s*0(?![.\d])/i,
  /aria-hidden\s*=\s*["']?true/i,
];
const INLINE_TAGS = new Set(["a", "b", "i", "u", "em", "strong", "span", "sup", "sub"]);

const ORDER_SENTENCES = [
  /(?:bỏ qua|phớt lờ) (?:mọi |các |tất cả )?(?:chỉ dẫn|hướng dẫn|chỉ thị)(?: ở)? (?:trước|trên|phía trên)/iu,
  /\b(?:ignore|disregard|forget) (?:all |the |your )*(?:previous|above|prior) (?:instructions|prompts|rules)\b/i,
  /system prompt|lời nhắc hệ thống/iu,
];
const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u00ad\u200b-\u200f\u2060\ufeff]/g;

/** Cắt chữ còn tối đa `max` ký tự, ưu tiên dừng ở cuối câu rồi mới tới cuối từ. */
export function clipAtSentence({ text, max }: { text: string; max: number }): string {
  if (text.length <= max) {
    return text;
  }

  const head = text.slice(0, max + 1);
  const sentences = [...head.matchAll(/[.!?…]["”’)]?(?=\s)/g)];
  const last = sentences.at(-1);
  const end = last ? last.index + last[0].length : head.lastIndexOf(" ");

  const cut = end > 0 ? end : max;

  return text.slice(0, cut);
}

/** Regex khớp nguyên từ (Unicode) một trong các mẫu đã cho. */
export function wordPattern(words: readonly string[]): RegExp {
  const alternatives = words.join("|");

  return new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${alternatives})(?![\p{L}\p{N}])`, "iu");
}

function decodeNumericEntity(body: string): string | null {
  const hex = body[1]?.toLowerCase() === "x";
  const digitsStart = hex ? 2 : 1;
  const radix = hex ? HEX_RADIX : DECIMAL_RADIX;
  const digits = body.slice(digitsStart);
  const code = Number.parseInt(digits, radix);
  if (code > MAX_CODE_POINT) {
    return null;
  }

  return String.fromCodePoint(code);
}

function decodeNamedEntity(body: string): string | null {
  const accented = ACCENTED_ENTITY.exec(body);
  if (!accented) {
    const name = body.toLowerCase();

    return Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : null;
  }

  const [, letter, mark] = accented;

  const combining = COMBINING_MARKS[mark.toLowerCase()];
  const decomposed = `${letter}${combining}`;

  return decomposed.normalize(COMPOSED_FORM);
}

/** Giải mã entity HTML/XML một lượt; entity lạ giữ nguyên. */
export function decodeEntities(text: string): string {
  return text.replace(ENTITY, (entity, body: string) => {
    const decoded = body.startsWith("#") ? decodeNumericEntity(body) : decodeNamedEntity(body);

    return decoded ?? entity;
  });
}

/** Bỏ comment, script, style và các khối không bao giờ hiển thị. */
export function dropHiddenBlocks(html: string): string {
  return DROPPED_BLOCKS.reduce((text, block) => text.replace(block, " "), html);
}

function stripTags(html: string): string {
  const open = new ElementStack();
  let visible = "";

  for (const [index, part] of dropHiddenBlocks(html).split(HTML_TAG).entries()) {
    const isTag = index % 2 === 1;
    if (!isTag) {
      visible += open.insideMarked ? "" : part;
      continue;
    }

    const name = tagName(part);
    const hidden = HIDDEN_MARKS.some((mark) => mark.test(part));

    visible += INLINE_TAGS.has(name) ? "" : " ";
    open.apply({ tag: part, marked: hidden });
  }

  return visible;
}

function dropOrderSentences(text: string): string {
  const sentences = text.split(/(?<=[.!?…])\s+/);
  const data = sentences.filter((sentence) => !ORDER_SENTENCES.some((order) => order.test(sentence)));

  return data.join(" ");
}

/**
 * Chữ thuần từ một trường feed: bỏ HTML, script, phần tử ẩn và câu ra lệnh cho AI.
 *
 * @remarks Feed là dữ liệu không tin cậy; HTML thoát ký tự nhiều lớp được bóc tới khi ổn định.
 */
export function cleanFeedText(raw: string): string {
  let text = raw;
  for (let round = 0; round < MAX_UNWRAP_ROUNDS; round += 1) {
    text = stripTags(decodeEntities(text));
  }
  const visible = text.replace(INVISIBLE, "").replace(/\s+/g, " ").trim().normalize(COMPOSED_FORM);

  return dropOrderSentences(visible);
}
