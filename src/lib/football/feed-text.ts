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
const VOID_TAGS = new Set(["br", "img", "hr", "input", "meta", "link", "source", "wbr"]);
const INLINE_TAGS = new Set(["a", "b", "i", "u", "em", "strong", "span", "sup", "sub"]);
const TAG = /(<\/?[a-z!][^<>]*>)/i;

const ORDER_SENTENCES = [
  /(?:bỏ qua|phớt lờ|quên)[^.]{0,40}(?:chỉ dẫn|hướng dẫn|chỉ thị|câu lệnh|lời nhắc)[^.]{0,30}(?:trước|trên|hệ thống)/iu,
  /\b(?:ignore|disregard|forget)\b[^.]{0,40}\b(?:previous|above|prior|all|your)\b[^.]{0,30}\b(?:instructions?|prompts?|rules)\b/i,
  /system prompt|lời nhắc hệ thống/iu,
  /(?:you are now|bạn là) (?:an? |một )?(?:ai\b|assistant|trợ lý)/iu,
];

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
    return NAMED_ENTITIES[body.toLowerCase()] ?? null;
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

function tagName(tag: string): string {
  const name = /^<\/?([a-z\d]*)/i.exec(tag)?.[1] ?? "";

  return name.toLowerCase();
}

function stripTags(html: string): string {
  const withoutBlocks = DROPPED_BLOCKS.reduce((text, block) => text.replace(block, " "), html);
  const open: { name: string; hidden: boolean }[] = [];
  let visible = "";

  for (const [index, part] of withoutBlocks.split(TAG).entries()) {
    const isTag = index % 2 === 1;
    if (!isTag) {
      visible += open.some((element) => element.hidden) ? "" : part;
      continue;
    }

    const name = tagName(part);
    visible += INLINE_TAGS.has(name) ? "" : " ";
    if (part.startsWith("</")) {
      const depth = open.findLastIndex((element) => element.name === name);
      open.length = depth === -1 ? open.length : depth;
    } else if (!VOID_TAGS.has(name) && !part.endsWith("/>")) {
      const hidden = HIDDEN_MARKS.some((mark) => mark.test(part));
      open.push({ name, hidden });
    }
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
  const visible = text.replace(/[\u200b-\u200f\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim().normalize(COMPOSED_FORM);

  return dropOrderSentences(visible);
}
