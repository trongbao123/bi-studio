import type { RenderingNow } from "@/lib/live/types";
import { PERCENT_FULL, RENDER_QUEUE_HREF } from "./constants/home.constant";

/** Chương đang dựng. */
export interface RenderChapter {
  /** Số chương. */
  chapterNo: number;
  /** Tên chương. */
  title: string;
  /** Khoá kênh. */
  channel: string;
}

/** Tiến độ vẽ ảnh trên web của một chương. */
export interface WebArtCard {
  /** Số ảnh đã vẽ. */
  done: number;
  /** Tổng số ảnh. */
  total: number;
  /** Số chương. */
  chapterNo: number;
  /** Tên chương. */
  title: string;
  /** Khoá kênh. */
  channel: string;
}

/** Đầu vào thẻ đang dựng. */
export interface RenderCardInput {
  /** Video đang dựng; null khi không có. */
  rendering: RenderingNow | null;
  /** Số video đang chờ dựng. */
  queued: number;
  /** Chương của video đang dựng. */
  chapter: RenderChapter | null;
  /** Chương đang chờ vẽ ảnh web; null khi không có. */
  webArt: WebArtCard | null;
}

/** Thẻ đang dựng đã tính xong. */
export interface RenderCardModel {
  /** Máy rảnh: không dựng, không chờ, không chờ vẽ ảnh. */
  isIdle: boolean;
  /** Phần trăm dựng; null khi chưa biết. */
  pct: number | null;
  /** Bước đang dựng; null khi chưa biết. */
  stepText: string | null;
  /** Số video chờ dựng. */
  queued: number;
  /** Số chương đang dựng; null khi không dựng. */
  chapterNo: number | null;
  /** Tên chương; null khi không dựng. */
  title: string | null;
  /** Khoá kênh; null khi không dựng. */
  channel: string | null;
  /** Trang video đang dựng; null khi không dựng. */
  videoHref: string | null;
  /** Trang theo dõi hàng chờ. */
  queueHref: string;
  /** Tiến độ vẽ ảnh web; null khi không chờ. */
  web: (WebArtCard & { percent: number }) | null;
}

/**
 * Tiến độ vẽ ảnh kèm phần trăm.
 * @param webArt - tiến độ vẽ
 * @returns tiến độ kèm phần trăm làm tròn; null khi không có
 */
function withPercent(webArt: WebArtCard | null): (WebArtCard & { percent: number }) | null {
  if (webArt === null) {
    return null;
  }

  const ratio = webArt.total > 0 ? webArt.done / webArt.total : 0;
  const percent = Math.round(ratio * PERCENT_FULL);

  return { ...webArt, percent };
}

/**
 * Số chương của video đang dựng: ưu tiên chương đọc từ DB, rồi số trong live.
 * @param chapter - chương đọc từ DB
 * @param rendering - video đang dựng
 * @returns số chương; null khi không dựng
 */
function pickChapterNo(chapter: RenderChapter | null, rendering: RenderingNow | null): number | null {
  if (chapter) {
    return chapter.chapterNo;
  }

  return rendering?.number ?? null;
}

/**
 * Thẻ "Đang dựng": video đang dựng, hàng chờ và chờ vẽ ảnh web.
 * @param live - dữ liệu live và chương
 * @returns thẻ đã tính xong
 */
export function describeRenderCard(live: RenderCardInput): RenderCardModel {
  const { rendering, queued, chapter, webArt } = live;
  const isIdle = rendering === null && queued === 0 && webArt === null;
  const videoHref = rendering ? `/videos/${rendering.id}` : null;

  const chapterNo = pickChapterNo(chapter, rendering);
  const web = withPercent(webArt);

  return {
    isIdle, pct: rendering?.pct ?? null, stepText: rendering?.live ?? null, queued, chapterNo, title: chapter?.title ?? null,
    channel: chapter?.channel ?? null, videoHref, queueHref: RENDER_QUEUE_HREF, web,
  };
}
