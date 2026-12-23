import { chooseTitle } from "./vidiq";
import { UNICODE_FORM } from "@/lib/story/life-promise";
import { splitLifeTeaser, stripLifeMarkers } from "@/lib/story/life-teaser";
import type { VideoMeta } from "@/db/schema";
import { directLifeOpening, MAX_HOOK_SCORE_SECONDS, measuredHookSeconds, type DirectedOpening } from "./life-dialogue-hook";
import type { Cue } from "./text";
import { stripTags, type Script } from "./voice-cast";

/** Giới hạn số ký tự mỗi dòng nhật ký khi in cảnh báo đo teaser. */
const WARN_DETAIL_CHARS = 160;

/** Một phương án tiêu đề kèm điểm vidIQ. */
type ScoredOption = {
  /** Tiêu đề phương án. */
  title: string;
  /** Điểm vidIQ; null khi chưa chấm. */
  score: number | null;
};

/** Đầu vào chọn tiêu đề video. */
export type VideoTitleInput = {
  /** Chuyện đời dùng tiêu đề đã kiểm cùng phần metadata. */
  life: boolean;
  /** Tiêu đề meta AI sinh (kênh khác dùng khi không có điểm vidIQ). */
  aiTitle: string;
  /** Các phương án tiêu đề đã chấm. */
  options: readonly string[];
  /** Điểm vidIQ theo thứ tự `options`; null khi không chấm. */
  scores: readonly (number | null)[] | null;
  /** Từ khoá vidIQ ghi vào `seo.keywords`. */
  keywords: readonly string[];
};

/** Tiêu đề video đã chọn và thông tin SEO ghi kèm. */
export type VideoTitleChoice = {
  /** Tiêu đề video. */
  title: string;
  /** `seo.titleScore/titleOptions/keywords`; undefined khi không có điểm vidIQ. */
  seo: VideoMeta["seo"];
};

/**
 * Chuyện đời giữ tiêu đề đã kiểm cùng mô tả và thumbnail. Các thể loại khác dùng điểm vidIQ để chọn tiêu đề.
 */
export function chooseVideoTitle(o: VideoTitleInput): VideoTitleChoice {
  const scored: ScoredOption[] = o.options.map((title, index) => ({ title, score: o.scores?.[index] ?? null }));
  const hasScores = scored.some((option) => option.score !== null);
  if (!hasScores) {
    return { title: o.aiTitle, seo: undefined };
  }

  const title = o.life ? o.aiTitle : chooseTitle(scored).title;
  const titleScore = scored.find((option) => option.title === title)?.score ?? null;

  const seo = { titleScore, titleOptions: scored, keywords: [...o.keywords] };

  return { title, seo };
}

/** Đầu vào chọn câu thoại mở đầu (render cũ). */
export type DirectedOpeningInput = {
  /** Content chương (để biết đã có teaser chưa). */
  content: string;
  /** Kịch bản phân vai; null (kênh khác) thì không có mở đầu đạo diễn. */
  sourceScript: Script | null;
  /** Lời đọc của video (đúng nội dung chương). */
  longText: string;
  /** Chọn một câu thoại trong các câu ứng viên. */
  choose: (quotes: string[]) => Promise<string>;
};

/**
 * Câu thoại nhấc lên đầu video (đạo diễn mở đầu cũ). Content ĐÃ có teaser thì KHÔNG nhấc (không đẩy thoại lên trước teaser, AC-8) và
 * không tốn lượt AI chọn câu — video mở bằng teaser + câu nối.
 */
export async function directedOpeningFor(o: DirectedOpeningInput) {
  const hasTeaser = splitLifeTeaser(o.content).teaser !== null;
  if (!o.sourceScript || hasTeaser) {
    return null;
  }

  const opening = await directLifeOpening(o.sourceScript, o.longText, o.choose);

  return opening;
}

/** Đầu vào đo thời lượng đoạn teaser + câu nối trên cue thật. */
export type TeaserLeadMeasure = {
  /** Đoạn teaser + câu nối (đúng chữ trong content). */
  lead: string;
  /** Cue của bản giọng đã dựng. */
  cues: Cue[];
  /** Ghi cảnh báo khi đo lỗi. */
  warn: (message: string) => void;
};

/** Chữ nói được của văn bản: bỏ marker, thẻ và dấu câu, chữ thường — để so lead với cue. */
function spoken(text: string): string {
  return stripTags(stripLifeMarkers(text)).normalize(UNICODE_FORM).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Giây tại đó lead kết thúc khi cue chứa nó còn nối tiếp sang thân: ước theo tỉ lệ ký tự trong cue đó. */
function straddledEnd(cue: Cue, spokenBefore: number, spokenLead: number): number {
  const cueChars = Math.max(spoken(cue.text).length, 1);
  const share = (spokenLead - spokenBefore) / cueChars;

  return cue.start + (cue.end - cue.start) * Math.min(Math.max(share, 0), 1);
}

/** Giây kết thúc đoạn teaser + câu nối: gộp cue tới khi phủ hết lead (cue cuối có thể gộp cả đầu thân). Không cắt ở 30 giây — nhạc mở kéo theo độ dài lead. */
function leadEndSeconds(lead: string, cues: readonly Cue[]): number {
  const expected = spoken(lead);
  let prefix = "";
  for (const cue of cues) {
    const before = prefix.length;

    prefix += spoken(cue.text);
    if (prefix === expected) {
      return cue.end;
    }
    if (prefix.startsWith(expected)) {
      return straddledEnd(cue, before, expected.length);
    }
    if (!expected.startsWith(prefix)) {
      break;
    }
  }

  throw new Error("Phụ đề đầu bản đọc không khớp đoạn teaser + câu nối.");
}

/** Giây kết thúc của đoạn teaser + câu nối trên cue thật; đo lỗi → 0 + cảnh báo, không ném (AC-8). */
export function measureTeaserLeadSeconds(o: TeaserLeadMeasure): number {
  try {
    return leadEndSeconds(o.lead, o.cues);
  } catch (error) {
    const detail = error instanceof Error ? error.message.slice(0, WARN_DETAIL_CHARS) : String(error);
    o.warn(`Không đo được thời lượng teaser: ${detail}`);

    return 0;
  }
}

/** Đầu vào mốc kết thúc phần hook của video chuyện đời. */
export type LifeHookInput = {
  /** Câu thoại đạo diễn nhấc lên đầu (null nếu không có). */
  opening: Pick<DirectedOpening, "quote" | "isNatural"> | null;
  /** Content chương. */
  content: string;
  /** Cue của bản giọng đã dựng. */
  cues: Cue[];
  /** Ghi cảnh báo khi đo teaser lỗi. */
  warn: (message: string) => void;
};

/** Giây kết thúc phần hook: câu thoại được nhấc (cũ) hoặc đoạn teaser + câu nối (mới); không có hook → 0. */
export function lifeHookSecondsFor(o: LifeHookInput): number {
  if (o.opening?.isNatural) {
    // Câu thoại tự nhiên có thể chung cue với phần dẫn, nên đo theo tỉ lệ thay vì đòi khớp ranh giới cue.
    const seconds = measureTeaserLeadSeconds({ lead: o.opening.quote, cues: o.cues, warn: o.warn });

    return Math.min(MAX_HOOK_SCORE_SECONDS, seconds);
  }
  if (o.opening) {
    return measuredHookSeconds(o.opening.quote, o.cues);
  }

  const { teaser, bridge } = splitLifeTeaser(o.content);
  if (teaser === null || bridge === null) {
    return 0;
  }

  const lead = `${teaser}\n\n${bridge}`;

  return measureTeaserLeadSeconds({ lead, cues: o.cues, warn: o.warn });
}
