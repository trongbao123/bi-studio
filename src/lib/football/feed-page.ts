import { ARTICLE_MAX_CHARS } from "./constants/news.constant";
import { cleanFeedText, dropHiddenBlocks } from "./feed-text";
import { ElementStack, HTML_TAG, tagName } from "./html-elements";

/** Ngày đăng thật và thân bài đọc từ trang của một bài. */
export interface ArticlePage {
  publishedAt: Date | null;
  body: string;
}

const BODY_REGIONS: Readonly<Record<string, RegExp>> = {
  "vnexpress.net": /class="[^"]*\bfck_detail\b/,
  "tuoitre.vn": /class="[^"]*\bdetail-content\b/,
  "thanhnien.vn": /class="[^"]*\bdetail-content\b/,
  "dantri.com.vn": /id="desktop-in-article"|class="[^"]*\be-magazine__body\b/,
  "bbc.co.uk": /^<article[\s>]/,
  "bbc.com": /^<article[\s>]/,
  "theguardian.com": /class="[^"]*\barticle-body-commercial-selector\b/,
  "espn.com": /class="article-body"/,
};
const LINKED = /https?:\/\//i;
const SKIPPED_ELEMENTS = new Set(["figure", "figcaption", "aside", "article", "nav", "footer"]);
const SKIPPED_MARKS = /related|promo|caption|location-stamp|VCSortable/i;
const CLASS_OR_ID = /\s(?:class|id)="[^"]*"/gi;
const ARTICLE_TYPE = /(?:Article|BlogPosting)$/;
const ZONED_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;

function regionOf(url: string): RegExp | null {
  const host = URL.parse(url)?.hostname ?? "";
  const domain = Object.keys(BODY_REGIONS).find((candidate) => host === candidate || host.endsWith(`.${candidate}`));

  return domain ? BODY_REGIONS[domain] : null;
}

class ParagraphCollector {
  readonly paragraphs: string[] = [];
  private readonly open = new ElementStack();
  private paragraph = "";

  constructor(private readonly region: RegExp) {}

  get entered(): boolean {
    return this.open.depth > 0;
  }

  text(part: string): void {
    this.paragraph += this.reading() ? part : "";
  }

  tag(part: string): void {
    const name = tagName(part);

    if (!this.entered) {
      this.enter(part);

      return;
    }
    if (part.startsWith("</")) {
      this.close({ part, name });

      return;
    }

    const labels = part.match(CLASS_OR_ID)?.join("") ?? "";
    const marked = SKIPPED_ELEMENTS.has(name) || SKIPPED_MARKS.test(labels);
    this.open.apply({ tag: part, marked });
    this.startOrExtend({ part, name });
  }

  private reading(): boolean {
    return this.paragraph !== "" && !this.open.insideMarked;
  }

  private enter(part: string): void {
    if (this.region.test(part)) {
      this.open.apply({ tag: part, marked: false });
    }
  }

  private startOrExtend({ part, name }: { part: string; name: string }): void {
    if (name === "p" && !this.open.insideMarked) {
      this.paragraph = part;
    } else {
      this.text(part);
    }
  }

  private close({ part, name }: { part: string; name: string }): void {
    this.open.apply({ tag: part, marked: false });
    if (name === "p" && this.paragraph !== "") {
      this.paragraphs.push(this.paragraph);
      this.paragraph = "";
    }
  }
}

function regionParagraphs({ html, region }: { html: string; region: RegExp }): string[] {
  const collector = new ParagraphCollector(region);
  let started = false;
  for (const [index, part] of dropHiddenBlocks(html).split(HTML_TAG).entries()) {
    if (index % 2 === 1) {
      collector.tag(part);
    } else {
      collector.text(part);
    }
    if (started && !collector.entered) {
      break;
    }

    started = collector.entered;
  }

  return collector.paragraphs;
}

function capParagraphs(paragraphs: string[]): string {
  let body = "";
  for (const paragraph of paragraphs) {
    const longer = body ? `${body} ${paragraph}` : paragraph;
    if (longer.length > ARTICLE_MAX_CHARS) {
      break;
    }

    body = longer;
  }

  return body || (paragraphs[0]?.slice(0, ARTICLE_MAX_CHARS) ?? "");
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null;
    }

    throw error;
  }
}

function scriptDocument(script: string): unknown {
  const start = script.indexOf(">") + 1;
  const end = script.indexOf("</script>");
  const json = script.slice(start, end).trim();

  return parseJson(json);
}

function graphNodes(document: unknown): unknown[] {
  const graph = (document as { "@graph"?: unknown } | null)?.["@graph"] ?? document;

  return Array.isArray(graph) ? graph : [graph];
}

function linkedDataNodes(html: string): Record<string, unknown>[] {
  const scripts = html.split("<script").slice(1);
  const blocks = scripts.filter((script) => script.slice(0, script.indexOf(">")).includes("application/ld+json"));
  const documents = blocks.map(scriptDocument);
  const nodes = documents.flatMap(graphNodes);

  return nodes.filter((node) => typeof node === "object" && node !== null) as Record<string, unknown>[];
}

function isArticleNode(node: Record<string, unknown>): boolean {
  const types = [node["@type"]].flat();

  return types.some((type) => typeof type === "string" && ARTICLE_TYPE.test(type));
}

function cleanParagraphs(rawParagraphs: string[]): string[] {
  const cleaned = rawParagraphs.map(cleanFeedText);

  return cleaned.filter((paragraph) => paragraph !== "" && !LINKED.test(paragraph));
}

function textProperty({ nodes, name }: { nodes: Record<string, unknown>[]; name: string }): string {
  const values = nodes.map((node) => node[name]);
  const found = values.find((value) => typeof value === "string" && value !== "");

  return typeof found === "string" ? found : "";
}

/** Đọc ngày đăng và thân bài: ưu tiên JSON-LD, rồi tới vùng thân bài riêng của từng báo. */
export function parseArticlePage({ html, url }: { html: string; url: string }): ArticlePage {
  const nodes = linkedDataNodes(html).filter(isArticleNode);
  const date = textProperty({ nodes, name: "datePublished" });
  const publishedAt = ZONED_ISO.test(date) ? new Date(date) : null;
  const declared = textProperty({ nodes, name: "articleBody" });
  const region = regionOf(url);
  const scraped = region ? regionParagraphs({ html, region }) : [];
  const teaser = declared.length * 2 < scraped.join(" ").length;
  const rawParagraphs = declared && !teaser ? declared.split(/\n+/) : scraped;
  const paragraphs = cleanParagraphs(rawParagraphs);
  const body = capParagraphs(paragraphs);

  return { publishedAt, body };
}
