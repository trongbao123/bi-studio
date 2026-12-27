import { createHash, randomUUID } from "node:crypto";
import { pinRadioSupplement } from "./radio-stock-cache";
import { open, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { z } from "zod";
import { pixabayPreview } from "@/lib/radio-pixabay";
import { unavailableSupplementIds, registerRadioSupplement, loadFixedLibrary, loadRadioCatalog, radioFileExists, type RadioClipState } from "./radio-library";
import { ffmpeg, duration } from "./ffmpeg";
import { drawImage, isModerationBlock } from "./images";
import { QuotaExhaustedError } from "@/lib/ai";
import { WebArtistPendingError } from "@/lib/web-artist/web-artist";
import { drawRadioPortrait, throwIfWebArtPending } from "./radio-web-images";
import { RadioScene } from "./enums/RadioScene.enum";
import type { RecordedNarration } from "./recorded-narration";
import type { Cue } from "./text";
import { planRadioSegments, radioPortraitPrompt, radioSceneryPrompt, type RadioSegment, type RadioStoryContext } from "./radio-story";

export { planRadioSegments, radioPortraitPrompt } from "./radio-story";
import {
  RADIO_HASH_ALGORITHM, PIXABAY_MEDIA_HOSTS, PIXABAY_REDIRECTS, PIXABAY_SEARCH, PIXABAY_SEARCH_REDIRECT, RADIO_PORTRAIT_COUNT, RADIO_PICTURE,
  STOCK_CACHE_FOLDER, STOCK_LIMITS, STUDIO_BACKDROP, UNSUITABLE_VIDEO, PIXABAY_CACHE,
} from "./constants/radio-assets.constant";

/** Các biến thể kích thước là object theo tên trong phản hồi Videos API. */
const pixabayVideo = z.object({
  id: z.number().int().positive(), duration: z.number().positive(), pageURL: z.url(),
  tags: z.string(), user: z.string(),
  videos: z.record(z.string(), z.object({ width: z.number(), height: z.number(), url: z.string() })),
});

/** Cache cả kết quả rỗng trước khi thử tải media. */
const pixabayResults = z.object({ hits: z.array(z.unknown()) });

/** Không chuyển kết nối media tới origin, cổng hoặc thông tin đăng nhập từ API trả về. */
function allowedMediaUrl(mediaLink: string) {
  if (!URL.canParse(mediaLink)) {
    return false;
  }

  const url = new URL(mediaLink);
  const official = PIXABAY_MEDIA_HOSTS.includes(url.hostname);
  const allowed = url.protocol === "https:" && official && !url.port && !url.username && !url.password;

  return allowed;
}

/** Trong các file của cùng clip, 1080p nhỏ nhất đủ dùng cho runner CPU. */
function preferredFile(video: z.infer<typeof pixabayVideo>) {
  const variants = Object.values(video.videos);
  const eligible = variants.filter((file) =>
    file.width >= STOCK_LIMITS.width && file.height >= STOCK_LIMITS.height &&
    file.width > file.height && allowedMediaUrl(file.url));
  eligible.sort((left, right) => left.width - right.width);

  return eligible[0];
}

/** Bỏ qua clip ngắn, cận mặt và timelapse trước khi chọn biến thể Full HD. */
export function selectRadioClip(videos: readonly unknown[], excludedIds = new Set<number>(), requirePreview = false) {
  for (const candidate of videos) {
    const parsed = pixabayVideo.safeParse(candidate);
    if (!parsed.success) {
      continue;
    }

    const video = parsed.data;
    const unsuitable = video.duration < STOCK_LIMITS.preferredSeconds || excludedIds.has(video.id) || UNSUITABLE_VIDEO.test(video.tags);
    if (unsuitable) {
      continue;
    }

    const file = preferredFile(video);
    if (file) {
      const credit = `${video.user} · ${video.pageURL}`;

      const preview = pixabayPreview(candidate);
      if (requirePreview && !preview) {
        continue;
      }

      return { id: video.id, link: file.url, credit, preview };
    }
  }
}

/** Tên file ổn định cho cùng yêu cầu ảnh hoặc bối cảnh. */
function assetTag(key: string) {
  const hash = createHash(RADIO_HASH_ALGORITHM).update(key).digest("hex").slice(0, 16);

  return hash;
}

/** Cặp URL và đường dẫn xác định bởi clip đã chọn. */
type ClipDownload = {
  /** URL HTTPS lấy từ Pixabay. */
  link: string;
  /** Đích của file đã kiểm định. */
  file: string;
};

/** Dùng chung deadline cho cả chuỗi redirect và việc đọc nội dung. */
async function fetchStockFile(link: string) {
  const signal = AbortSignal.timeout(STOCK_LIMITS.downloadMs);
  let target = link;
  for (let hop = 0; hop <= STOCK_LIMITS.redirects; hop++) {
    if (!allowedMediaUrl(target)) {
      throw new Error("Pixabay trả URL tải ngoài CDN cho phép.");
    }

    const download = await fetch(target, { signal, redirect: "manual" });
    if (!PIXABAY_REDIRECTS.includes(download.status)) {
      return download;
    }

    await download.body?.cancel();
    const destination = download.headers.get("location");
    if (!destination) {
      throw new Error("Pixabay chuyển hướng thiếu địa chỉ tải.");
    }

    target = new URL(destination, target).href;
  }

  throw new Error("Pixabay chuyển hướng tải quá nhiều lần.");
}

/** Truyền từng khối xuống file tạm. File chỉ xuất hiện trong cache sau khi probe thành công. */
export async function downloadClip(source: ClipDownload) {
  const download = await fetchStockFile(source.link);
  if (!download.ok || !download.body) {
    throw new StockFailure(`HTTP ${download.status}`);
  }

  const partial = `${source.file}.${randomUUID()}.mp4`;
  try {
    const output = await open(partial, "wx");
    try {
      let received = 0;
      const body = Readable.fromWeb(download.body as Parameters<typeof Readable.fromWeb>[0]);
      for await (const chunk of body) {
        received += chunk.length;
        if (received > STOCK_LIMITS.maxBytes) {
          throw new Error("Clip Pixabay vượt ngân sách dung lượng.");
        }

        await output.writeFile(chunk);
      }
    } finally {
      await output.close();
    }

    const seconds = await duration(partial);
    if (!(seconds > 0)) {
      throw new Error("Clip Pixabay không có thời lượng hợp lệ.");
    }

    await ffmpeg(["-i", partial, "-map", "0:v:0", "-frames:v", "1", "-f", "null", "-"]);
    await rename(partial, source.file);
  } finally {
    await rm(partial, { force: true });
  }
}

/** Nguồn và đích một lượt tra, kho dùng chung giữa các video. */
type StockSearch = {
  /** Thư mục cache stock, độc lập cache ảnh từng truyện. */
  cacheDir: string;
  /** Chỉ dùng key cho HTTPS search của Pixabay. */
  apiKey: string;
  /** Từ khoá cảnh quan, không chứa lời đọc. */
  query: string;
};

/** Chỉ các lỗi do ứng dụng tạo mới được in nguyên văn để tránh lộ URL truy vấn có key. */
class StockFailure extends Error {}

/** Thay file một lần sau khi ghi xong để các runner cùng cache luôn đọc được bản đầy đủ. */
async function replaceCacheFile(file: string, contents: string) {
  const partial = `${file}.${randomUUID()}`;
  try {
    await writeFile(partial, contents);
    await rename(partial, file);
  } finally {
    await rm(partial, { force: true });
  }
}

/** Receipt hỏng được thay bằng kết quả mới. Giữ receipt cũ tới khi đã có bản hợp lệ. */
async function cachedHits(file: string) {
  if (!(await radioFileExists(file))) {
    return;
  }

  const entry = await stat(file);
  if (Date.now() - entry.mtimeMs >= STOCK_LIMITS.cacheMs) {
    return;
  }

  const raw = await readFile(file, PIXABAY_CACHE.encoding);
  try {
    const parsed = pixabayResults.safeParse(JSON.parse(raw));

    return parsed.data?.hits;
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }

    return undefined;
  }
}

/** Đọc kết quả tìm trong 24 giờ, kể cả khi lần tải media trước thất bại. */
async function searchPixabay(searchRequest: StockSearch) {
  const queryTag = assetTag(searchRequest.query);
  const receiptPath = path.join(searchRequest.cacheDir, `${queryTag}.json`);
  const hits = await cachedHits(receiptPath);
  if (hits) {
    return hits;
  }

  const cooldownPath = path.join(searchRequest.cacheDir, PIXABAY_CACHE.cooldown);
  if (await radioFileExists(cooldownPath)) {
    const retryAt = Number(await readFile(cooldownPath, PIXABAY_CACHE.encoding));
    if (retryAt > Date.now()) {
      throw new StockFailure("đang chờ đặt lại hạn mức");
    }
  }

  const url = new URL(PIXABAY_SEARCH);
  url.search = new URLSearchParams({ q: searchRequest.query, key: searchRequest.apiKey, video_type: "film",
    safesearch: "true", min_width: String(STOCK_LIMITS.width), min_height: String(STOCK_LIMITS.height),
    per_page: STOCK_LIMITS.searchCount }).toString();
  const signal = AbortSignal.timeout(STOCK_LIMITS.searchMs);
  const searchResponse = await fetch(url, { redirect: PIXABAY_SEARCH_REDIRECT, signal });
  const quotaExhausted = searchResponse.status === PIXABAY_CACHE.rateLimited || searchResponse.headers.get("x-ratelimit-remaining") === "0";
  if (quotaExhausted) {
    const reset = Number(searchResponse.headers.get("x-ratelimit-reset")) || PIXABAY_CACHE.resetSeconds;
    const retryAt = Date.now() + Math.max(1, reset) * PIXABAY_CACHE.millisecondsPerSecond;
    await replaceCacheFile(cooldownPath, String(retryAt));
  }

  if (!searchResponse.ok) {
    throw new StockFailure(`HTTP ${searchResponse.status}`);
  }

  const search = pixabayResults.parse(await searchResponse.json());
  await replaceCacheFile(receiptPath, JSON.stringify(search));

  return search.hits;
}

/** File tải thành công tồn tại lâu hơn cache kết quả tìm kiếm. */
async function resolveSupplement(search: SupplementRequest) {
  await mkdir(search.cacheDir, { recursive: true });
  const hits = await searchPixabay(search);
  const clip = selectRadioClip(hits, search.excluded, Boolean(search.registerSupplement));
  if (!clip) {
    return;
  }

  const file = path.join(search.cacheDir, `${clip.id}.mp4`);
  if (!(await radioFileExists(file))) {
    await downloadClip({ file, link: clip.link });
  }

  const renderFile = search.renderDir
    ? await pinRadioSupplement({ file, renderDir: search.renderDir, id: clip.id })
    : file;

  if (search.registerSupplement) {
    if (!clip.preview) {
      return;
    }

    const { id, seconds, posterUrl, previewUrl } = clip.preview;
    const registered = await search.registerSupplement({ id, seconds, posterUrl, previewUrl, scene: search.scene });
    if (!registered) {
      return;
    }
  }

  return { id: clip.id, file: renderFile, credit: clip.credit };
}

/** Một phần nền giữ nguyên thời lượng cả khi không có clip stock. */
export type RadioBackground = {
  /** ID thực sự được phát ở đúng vị trí, có thể trống với nền tĩnh. */
  clipId?: number;
  /** Bối cảnh của clip thay thế nếu kho thiếu bối cảnh đã định. */
  actualScene?: RadioScene;
  /** Giây phát nền theo timeline. */
  seconds: number;
  /** Vắng file nghĩa là compositor dùng nền tĩnh. */
  file?: string;
};

/** Đầu vào chọn stock cho toàn bộ các cửa sổ lời kể. */
type RadioStockRequest = Omit<StockSearch, "query"> & {
  /** Thư mục chứa manifest và các clip đã chuẩn hóa. */
  libraryDir?: string;
  /** Thư mục làm việc riêng của video. */
  renderDir?: string;
  /** Runner ghi metadata trước khi đưa ID vào timeline. */
  registerSupplement?: typeof registerRadioSupplement;
  /** Runner luôn nạp DB. Trình dựng thử độc lập có thể chỉ dùng manifest. */
  catalog?: readonly RadioClipState[];
  /** Cùng truyện chọn cùng điểm bắt đầu trong mỗi bối cảnh. */
  storySeed?: string;
  /** Thứ tự phát được dùng để xoay vòng theo từng cảnh. */
  segments: RadioSegment[];
  /** Thông báo hạ cấp nguồn, chỉ ghi lỗi đã lược bí mật. */
  log: (message: string) => void;
};

/** Tệp đã tải và bản ghi Pixabay được dùng để ghi nguồn cuối video. */
type ResolvedRadioClip = {
  /** ID dùng chung giữa manifest và API, độc lập đường dẫn cache. */
  id: number;
  /** Bối cảnh thực của clip, kể cả khi dùng nguồn dự phòng. */
  scene: RadioScene;
  /** Tệp local đã sẵn sàng cho compositor. */
  file: string;
  /** Nguồn được ghi khi clip thực sự xuất hiện trong timeline. */
  credit: string;
};

/** Bối cảnh quyết định quyền phát lại một clip đã được quản trị. */
type SupplementRequest = StockSearch & Pick<RadioStockRequest, "renderDir" | "registerSupplement"> & {
  scene: RadioScene;
  excluded: Set<number>;
};

/** Chỉ trả clip mới, không phát lại ID vừa dùng hoặc đã có trong thư viện của bối cảnh. */
async function supplementalClip(request: SupplementRequest & { log: RadioStockRequest["log"] }) {
  try {
    const clip = await resolveSupplement(request);
    if (!clip) {
      request.log(`Pixabay: không có clip phù hợp cho “${request.query}”.`);
    }

    return clip;
  } catch (error) {
    const networkError = error instanceof TypeError || error instanceof DOMException;
    const cause = networkError ? "lỗi kết nối hoặc quá thời gian chờ" : "dữ liệu hoặc tệp không hợp lệ";
    const detail = error instanceof StockFailure ? error.message : cause;
    request.log(`Pixabay: ${detail}, dùng nguồn dự phòng.`);

    return undefined;
  }
}

/** Dữ liệu xoay vòng của một bối cảnh tại cửa sổ đang dựng. */
type SceneRotationRequest = {
  /** Các clip đã tải của đúng bối cảnh. */
  pool: ResolvedRadioClip[];
  /** Số clip cố định đã phát trong vòng này. */
  count: number;
  /** ID trước đó để tránh lặp khi hai truy vấn cùng tìm thấy một clip. */
  previous?: ResolvedRadioClip;
  /** Mỗi truyện có điểm bắt đầu ổn định khi dựng lại. */
  seed: number;
};

/** Thứ tự trong manifest là thứ tự phát, chỉ dịch điểm bắt đầu theo truyện. */
function fixedSceneRotation(request: SceneRotationRequest) {
  const { pool, count, previous, seed } = request;
  if (!pool.length) {
    return { clip: undefined, needsSupplement: true };
  }

  const next = pool[(seed + count) % pool.length];
  const repeats = next.id === previous?.id;
  const clip = repeats ? pool.find(candidate => candidate.id !== previous?.id) : next;
  const endOfCycle = count > 0 && count % pool.length === 0;
  const needsSupplement = !clip || endOfCycle;

  return { clip, needsSupplement };
}

/** Mỗi vòng phát hết clip cố định của bối cảnh rồi mới thử thêm một clip từ API. */
export async function resolveRadioStock(stockRequest: RadioStockRequest) {
  const backgrounds: RadioBackground[] = [];
  const credits = new Set<string>();
  const radioClipIds: number[] = [];
  const entries = stockRequest.catalog?.map<[number, RadioClipState]>(clip => [clip.id, clip]);
  const catalog = entries && new Map(entries);

  const fixed = await loadFixedLibrary({ ...stockRequest, catalog }).catch(() => {
    stockRequest.log("Không đọc được manifest thư viện nền.");

    return [];
  });
  const hasKey = Boolean(stockRequest.apiKey.trim());
  if (!hasKey) {
    stockRequest.log("Thiếu PIXABAY_API_KEY, bỏ qua nguồn nền bổ sung.");
  }

  const plays = new Map<RadioScene, number>();
  const unavailableQueries = new Set<string>();
  const reported = new Set<string>();
  const seed = stockRequest.storySeed ? createHash(RADIO_HASH_ALGORITHM).update(stockRequest.storySeed).digest().readUInt32BE() : 0;
  let previous: ResolvedRadioClip | undefined;
  for (const { scene, query, seconds } of stockRequest.segments) {
    const pool = fixed.filter(clip => clip.scene === scene);
    const count = plays.get(scene) ?? 0;
    const rotation = fixedSceneRotation({ pool, count, previous, seed });
    const allowSearch = rotation.needsSupplement && hasKey && !unavailableQueries.has(query);
    const fixedIds = pool.map(clip => clip.id);
    const unavailable = unavailableSupplementIds({ catalog, scene });
    const excluded = new Set([...fixedIds, ...unavailable]);
    if (previous) {
      excluded.add(previous.id);
    }
    const supplement = allowSearch ? await supplementalClip({ ...stockRequest, scene, query, excluded }) : undefined;
    if (allowSearch && !supplement) {
      unavailableQueries.add(query);
    }
    const backup = fixed.find(clip => clip.id !== previous?.id) ?? previous;
    const fixedMatch = rotation.clip ?? backup;
    const match: ResolvedRadioClip | undefined = supplement ? { ...supplement, scene } : fixedMatch;
    const nextCount = supplement ? 0 : count + 1;
    plays.set(scene, nextCount);
    previous = match;
    if (!match) {
      backgrounds.push({ seconds });
      continue;
    }

    radioClipIds.push(match.id);
    backgrounds.push({ file: match.file, seconds, clipId: match.id, actualScene: match.scene });
    credits.add(match.credit);
    const substitution = `${scene} → ${match.scene}`;
    if (match.scene !== scene && !reported.has(substitution)) {
      stockRequest.log(`Thiếu clip nền phù hợp, dùng bối cảnh dự phòng ${substitution}.`);
      reported.add(substitution);
    }
  }
  const stockCredit = credits.size ? `Video nền Pixabay: ${[...credits].join(", ")}` : "";

  return { backgrounds, stockCredit, radioClipIds };
}

/** Lỗi nhà cung cấp có thể chứa prompt và token; giữ loại lỗi có thể xử lý trong log công khai. */
function imageFailureReason(error: unknown) {
  if (error instanceof QuotaExhaustedError) {
    return "hết hạn mức vẽ";
  }
  if (isModerationBlock(error)) {
    return "ảnh bị nhà cung cấp từ chối kiểm duyệt";
  }

  const detail = error instanceof Error ? error.message : String(error);
  const network = /timeout|timed out|fetch failed|ECONN|ENETWORK|ETIMEDOUT/i.test(detail);
  if (network) {
    return "lỗi kết nối hoặc hết thời gian chờ";
  }

  const status = detail.match(/(?:HTTP|status)\s*[:=]?\s*(\d{3})/i)?.[1];
  const reason = status ? `HTTP ${status}` : "nhà cung cấp không trả ảnh hợp lệ";

  return reason;
}

/**
 * Tạo một người kể cố định và chỉ vẽ thêm một nền phong cảnh khi có đoạn thiếu stock.
 * @param storyRender - lời kể, thư mục dựng, cue/thời lượng và hàm log của lượt dựng
 * @returns chân dung, nền từng đoạn và ghi công stock
 */
export async function prepareRadioAssets(storyRender: RadioStoryContext & {
  dir: string; cues: readonly Cue[]; seconds: number; log: (message: string) => void;
  recordedNarrator?: RecordedNarration["narrator"];
}) {
  const segments = planRadioSegments(storyRender);
  const configuredCache = process.env.RADIO_STOCK_CACHE_DIR || path.resolve(storyRender.dir, "..", STOCK_CACHE_FOLDER);
  const apiKey = process.env.PIXABAY_API_KEY ?? "";
  const libraryDir = process.env.RADIO_LIBRARY_DIR;
  const sharesLibrary = libraryDir && path.resolve(configuredCache) === path.resolve(libraryDir);
  const cacheDir = sharesLibrary ? path.join(configuredCache, STOCK_CACHE_FOLDER) : configuredCache;
  const catalog = await loadRadioCatalog();
  const stock = await resolveRadioStock({ catalog, renderDir: storyRender.dir, registerSupplement: registerRadioSupplement, segments, cacheDir, libraryDir, apiKey, storySeed: storyRender.story, log: storyRender.log });
  const prompt = radioPortraitPrompt(storyRender.recordedNarrator);
  const portraitTag = assetTag(prompt);
  const original = path.join(storyRender.dir, `radio-narrator-${portraitTag}.jpg`);
  const portrait = path.join(storyRender.dir, `radio-narrator-${portraitTag}.png`);
  const portraitExists = await radioFileExists(portrait);
  const portraitPending = portraitExists ? [] : await drawRadioPortrait({ prompt, original, portrait });

  const missingQueries = new Set<string>();
  for (const [index, background] of stock.backgrounds.entries()) {
    if (!background.file) {
      missingQueries.add(segments[index].query);
    }
  }

  if (!missingQueries.size) {
    throwIfWebArtPending(portraitPending);

    return { ...stock, portrait, segments, fallbackImage: undefined, imagesUsed: RADIO_PORTRAIT_COUNT };
  }

  const sceneryPrompt = radioSceneryPrompt(missingQueries);
  const sceneryTag = assetTag(sceneryPrompt);
  const fallbackImage = path.join(storyRender.dir, `radio-scenery-${sceneryTag}.jpg`);
  try {
    await drawImage(sceneryPrompt, fallbackImage, RADIO_PICTURE.scenery);
  } catch (error) {
    if (error instanceof WebArtistPendingError) {
      throw new WebArtistPendingError([...portraitPending, ...error.requests]);
    }

    const failure = imageFailureReason(error);
    storyRender.log(`Không vẽ được ảnh phong cảnh (${failure}), dùng nền phòng thu tĩnh.`);
    const backdrop = path.join(storyRender.dir, "radio-studio.jpg");
    await ffmpeg(["-f", "lavfi", "-i", STUDIO_BACKDROP, "-frames:v", "1", backdrop]);

    return { ...stock, portrait, segments, fallbackImage: backdrop, imagesUsed: RADIO_PORTRAIT_COUNT };
  }
  throwIfWebArtPending(portraitPending);
  const imagesUsed = RADIO_PORTRAIT_COUNT + 1;

  return { ...stock, portrait, segments, fallbackImage, imagesUsed };
}
