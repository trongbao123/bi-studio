// https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { articleParagraphs } from "./article-text";
import { siteOf } from "./article-site";
import {
  ARTICLE_TIMEOUT_MS, MAX_ARTICLE_BYTES, MAX_ARTICLE_REDIRECTS, MIN_ARTICLE_CHARS, MIN_ARTICLES, MIN_SITES,
} from "./constants/true-life.constant";

/** Cửa ra mạng, thay được khi kiểm thử. */
export type ArticleNetwork = {
  /** Hàm tải trang. */
  fetchImpl: typeof fetch;
  /** Hàm đổi tên máy ra địa chỉ IP. */
  resolveHost: (host: string) => Promise<string[]>;
};

/** Lời yêu cầu đọc một bài. */
export type ArticleRequest = {
  /** Địa chỉ bài. */
  url: string;
  /** Cửa ra mạng. */
  network?: ArticleNetwork;
};

/** Lời yêu cầu đọc mọi bài của một chuyện. */
export type SourcesRequest = {
  /** Địa chỉ các bài. */
  urls: readonly string[];
  /** Cửa ra mạng. */
  network?: ArticleNetwork;
};

/** Đoạn nguồn và các bài thật sự đọc được. */
export type ArticleSources = {
  /** Đoạn văn của mọi bài, nối theo thứ tự. */
  source: string[];
  /** Địa chỉ các bài đã đọc được. */
  urls: string[];
};

/** Không đủ bài để viết; không phải lỗi nội dung. */
export class SourceShortageError extends Error {}

const HTTPS_PROTOCOL = "https:";
const INTERNAL_SUFFIXES = [".localhost", ".local", ".internal"];
const REDIRECT_FIRST = 300;
const REDIRECT_END = 400;
const IPV4_FAMILY = 4;

const PRIVATE_V4: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
];
const PRIVATE_V6: ReadonlyArray<readonly [string, number]> = [
  ["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
];

function privateRanges(): BlockList {
  const ranges = new BlockList();
  for (const [network, prefix] of PRIVATE_V4) {
    ranges.addSubnet(network, prefix, "ipv4");
  }
  for (const [network, prefix] of PRIVATE_V6) {
    ranges.addSubnet(network, prefix, "ipv6");
  }

  return ranges;
}

const BLOCKED = privateRanges();

function isPrivateAddress(address: string): boolean {
  const family = isIP(address) === IPV4_FAMILY ? "ipv4" : "ipv6";

  return BLOCKED.check(address, family);
}

const DEFAULT_NETWORK: ArticleNetwork = {
  fetchImpl: (input, init) => fetch(input, init),
  resolveHost: async (host) => {
    const found = await lookup(host, { all: true });

    return found.map(({ address }) => address);
  },
};

async function assertPublicAddress(url: string, network: ArticleNetwork): Promise<void> {
  const address = URL.parse(url);
  const host = address?.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "") ?? "";
  const isPlain = address?.protocol === HTTPS_PROTOCOL && !address.username && !address.password;
  const isInternalName = host === "localhost" || INTERNAL_SUFFIXES.some((suffix) => host.endsWith(suffix));
  const isNamedHost = host !== "" && !isInternalName;
  if (!isPlain || !isNamedHost) {
    throw new Error(`Địa chỉ không được phép: ${host || "?"}`);
  }

  const targets = isIP(host) ? [host] : await network.resolveHost(host);
  if (targets.length === 0 || targets.some(isPrivateAddress)) {
    throw new Error(`Địa chỉ nội bộ: ${host}`);
  }
}

async function readCapped(reply: Response): Promise<string> {
  let size = 0;
  const cap = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > MAX_ARTICLE_BYTES) {
        throw new Error("Bài quá lớn.");
      }

      controller.enqueue(chunk);
    },
  });
  const capped = reply.body?.pipeThrough(cap);

  const bytes = await new Response(capped).arrayBuffer();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const html = decoder.decode(bytes);

  return html;
}

async function followArticle(url: string, network: ArticleNetwork, hopsLeft: number): Promise<string> {
  await assertPublicAddress(url, network);
  const signal = AbortSignal.timeout(ARTICLE_TIMEOUT_MS);
  const reply = await network.fetchImpl(url, { redirect: "manual", signal });
  const isRedirect = reply.status >= REDIRECT_FIRST && reply.status < REDIRECT_END;
  const location = reply.headers.get("location");
  if (isRedirect && location) {
    if (hopsLeft === 0) {
      throw new Error("Bài chuyển hướng quá nhiều.");
    }

    const next = new URL(location, url).href;

    return followArticle(next, network, hopsLeft - 1);
  }
  if (!reply.ok) {
    throw new Error(`Bài trả mã ${reply.status}.`);
  }

  return readCapped(reply);
}

/**
 * Tải một bài qua https, tự đi từng bước chuyển hướng để kiểm mỗi đích.
 * @param request - địa chỉ và cửa ra mạng
 * @returns các đoạn văn của bài
 * @throws Error khi địa chỉ bị chặn, trang lỗi, quá lớn hoặc chuyển hướng quá nhiều
 */
export async function readArticle({ url, network = DEFAULT_NETWORK }: ArticleRequest): Promise<string[]> {
  const html = await followArticle(url, network, MAX_ARTICLE_REDIRECTS);
  const paragraphs = articleParagraphs(html);

  return paragraphs;
}

/**
 * Đọc mọi bài của một chuyện; bài lỗi hoặc quá ngắn thì bỏ, chỉ in mã lỗi đếm được.
 * @param request - địa chỉ và cửa ra mạng
 * @returns đoạn nguồn và bài đã đọc
 * @throws SourceShortageError khi không đủ bài hoặc không đủ trang
 */
export async function readSources({ urls, network }: SourcesRequest): Promise<ArticleSources> {
  const source: string[] = [];
  const readUrls: string[] = [];
  for (const [index, url] of urls.entries()) {
    try {
      const paragraphs = await readArticle({ url, network });
      if (paragraphs.join("").length < MIN_ARTICLE_CHARS) {
        throw new Error("Bài quá ngắn.");
      }

      source.push(...paragraphs);
      readUrls.push(url);
    } catch (error) {
      console.log(`[true-life] bỏ bài ${index + 1}: ${error instanceof Error ? error.message : "lỗi lạ"}`);
    }
  }

  const readSites = readUrls.map((url) => siteOf(new URL(url).hostname));
  const sites = new Set(readSites);
  if (readUrls.length < MIN_ARTICLES || sites.size < MIN_SITES) {
    throw new SourceShortageError(`Chỉ đọc được ${readUrls.length} bài từ ${sites.size} trang.`);
  }

  return { source, urls: readUrls };
}
