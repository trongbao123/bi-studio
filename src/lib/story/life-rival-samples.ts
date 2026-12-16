import { RIVAL_BODY_SAMPLE_WORDS, RIVAL_BODY_START_RATIO, RIVAL_CTA_PHRASE, RIVAL_CTA_RANGE, RIVAL_CTA_SAMPLE_WORDS, RIVAL_OPENING_SAMPLE_WORDS, RIVAL_SAMPLE_HISTORY_LIMIT, RIVAL_SAMPLE_WORD_TOTAL, RIVAL_SENTENCE_END, RIVAL_SENTENCE_SEEK_CUES } from "./constants/life-rival.constant";
import { OpeningStyle } from "./enums/OpeningStyle.enum";
import { RivalBodySample } from "./enums/RivalBodySample.enum";
import type { TimedReferenceCue } from "./life-reference";
import { countWords, rivalOpeningText } from "./life-rival-measure";
import { LIFE_RIVAL_OPENING_CHARS, RIVAL_SAMPLE_ORDER } from "./life-rival-opening";

/** Video đã đo, đủ dữ liệu để chọn mẫu. */
export interface RivalSampleSource {
  /** ID video. */
  id: string;
  /** Lượt xem, dùng chọn video tốt nhất cho mỗi loại mẫu. */
  views: number;
  /** Kiểu mở đã phân loại; null khi không khớp. */
  openingStyle: OpeningStyle | null;
  /** Thời lượng (giây). */
  durationSeconds: number;
  /** Cue phụ đề đã khử lặp. */
  cues: readonly TimedReferenceCue[];
}

/** Đầu vào dựng danh sách mẫu. */
export interface RivalSampleInput {
  /** Video đã đo trong lượt gom này. */
  sources: readonly RivalSampleSource[];
  /** Danh sách mẫu đang nạp, để giữ chỗ thiếu; null khi chưa có. */
  previous: readonly string[] | null;
}

/** Danh sách mẫu theo thứ tự khoá và video nguồn của từng vị trí. */
export interface RivalSampleResult {
  /** Sáu mẫu theo RIVAL_SAMPLE_ORDER. */
  list: string[];
  /** ID video nguồn mỗi vị trí; null khi giữ mẫu cũ. */
  sourceIds: (string | null)[];
}

/** Một bản mẫu cũ lưu để hoàn tác. */
export interface RivalSampleHistoryEntry {
  /** Thời điểm lưu (ISO). */
  savedAt: string;
  /** Danh sách mẫu của bản đó. */
  list: string[];
}

/** Kết quả hoàn tác. */
export interface RivalSampleUndo {
  /** Danh sách mẫu khôi phục. */
  restored: string[];
  /** Lịch sử còn lại sau khi lấy bản gần nhất. */
  remaining: RivalSampleHistoryEntry[];
}

/** Tham số cắt văn bản theo từ và ký tự. */
interface CutLimits {
  /** Số từ tối đa. */
  maxWords: number;
  /** Số ký tự tối đa; bỏ trống = không giới hạn. */
  maxChars?: number;
}

/** So sánh xếp view giảm dần. */
function byViewsDescending(left: RivalSampleSource, right: RivalSampleSource): number {
  return right.views - left.views;
}

/** Văn bản kết thúc bằng dấu kết câu. */
function endsSentence(text: string): boolean {
  return RIVAL_SENTENCE_END.test(text.trim());
}

/** Cắt `text` ở cuối câu cuối cùng nằm trong giới hạn; không có dấu kết câu thì cắt theo từ. */
function cutAtSentence(text: string, { maxWords, maxChars }: CutLimits): string {
  const words = text.split(/\s+/).filter(Boolean);
  const wordLimited = words.slice(0, maxWords).join(" ");
  const clipped = maxChars === undefined ? wordLimited : wordLimited.slice(0, maxChars);
  const fullLength = words.join(" ").length;
  if (clipped.length >= fullLength) {
    return clipped;
  }

  const lastEnd = Math.max(clipped.lastIndexOf("."), clipped.lastIndexOf("!"), clipped.lastIndexOf("?"), clipped.lastIndexOf("…"));
  if (lastEnd < 0) {
    return clipped.trim();
  }

  return clipped.slice(0, lastEnd + 1);
}

/** Nối văn bản các cue từ chỉ số `startIndex` đến hết. */
function joinFrom(cues: readonly TimedReferenceCue[], startIndex: number): string {
  const texts = cues.slice(startIndex).map(cue => cue.text);

  return texts.join(" ");
}

/** Chỉ số cue đầu tiên từ `from` mà cue trước nó kết thúc câu; quá xa thì giữ `from`. */
function sentenceStartIndex(cues: readonly TimedReferenceCue[], from: number): number {
  const limit = Math.min(cues.length - 1, from + RIVAL_SENTENCE_SEEK_CUES);
  for (let index = Math.max(from, 1); index <= limit; index++) {
    if (endsSentence(cues[index - 1].text)) {
      return index;
    }
  }

  return from;
}

/** Chỉ số cue đầu tiên bắt đầu từ `seconds` trở đi; không có thì trả số cue. */
function firstCueIndexAt(cues: readonly TimedReferenceCue[], seconds: number): number {
  const index = cues.findIndex(cue => cue.startSeconds >= seconds);

  return index < 0 ? cues.length : index;
}

/** Mẫu mở: ~75 giây đầu cắt ở cuối câu. */
function openingSample(source: RivalSampleSource): string {
  const text = rivalOpeningText(source.cues);

  return cutAtSentence(text, { maxWords: RIVAL_OPENING_SAMPLE_WORDS, maxChars: LIFE_RIVAL_OPENING_CHARS });
}

/** Mẫu thân truyện: từ khoảng 30% video, căn vào đầu câu, cắt ở cuối câu. */
function bodySample(source: RivalSampleSource): string {
  const from = firstCueIndexAt(source.cues, source.durationSeconds * RIVAL_BODY_START_RATIO);
  const start = sentenceStartIndex(source.cues, from);

  return cutAtSentence(joinFrom(source.cues, start), { maxWords: RIVAL_BODY_SAMPLE_WORDS });
}

/** Chỉ số cue mời đăng ký giữa truyện; -1 khi không có. */
function ctaCueIndex(source: RivalSampleSource): number {
  const earliest = source.durationSeconds * RIVAL_CTA_RANGE.from;
  const latest = source.durationSeconds * RIVAL_CTA_RANGE.to;

  return source.cues.findIndex(cue => cue.startSeconds >= earliest && cue.startSeconds <= latest && RIVAL_CTA_PHRASE.test(cue.text));
}

/** Mẫu mời giữa truyện: từ cue mời, cắt ở cuối câu. */
function ctaSample(source: RivalSampleSource): string {
  const start = ctaCueIndex(source);

  return cutAtSentence(joinFrom(source.cues, start), { maxWords: RIVAL_CTA_SAMPLE_WORDS });
}

/** Video view cao nhất cho một loại mẫu; undefined khi không video nào hợp. */
function bestSource(sources: readonly RivalSampleSource[], kind: OpeningStyle | RivalBodySample): RivalSampleSource | undefined {
  const ranked = [...sources].sort(byViewsDescending);
  if (kind === RivalBodySample.BODY) {
    return ranked.find(source => bodySample(source).length > 0);
  }
  if (kind === RivalBodySample.BODY_CTA) {
    return ranked.find(source => ctaCueIndex(source) >= 0);
  }

  return ranked.find(source => source.openingStyle === kind && openingSample(source).length > 0);
}

/** Văn mẫu của `source` cho loại `kind`. */
function sampleOf(source: RivalSampleSource, kind: OpeningStyle | RivalBodySample): string {
  if (kind === RivalBodySample.BODY) {
    return bodySample(source);
  }
  if (kind === RivalBodySample.BODY_CTA) {
    return ctaSample(source);
  }

  return openingSample(source);
}

/** Dựng sáu mẫu: mỗi kiểu mở lấy video view cao nhất thuộc kiểu đó, thân và mời giữa truyện lấy video view cao nhất có đoạn tương ứng. */
export function buildRivalSampleList({ sources, previous }: RivalSampleInput): RivalSampleResult {
  const samples: string[] = [];
  const sourceIds: (string | null)[] = [];
  for (const [index, kind] of RIVAL_SAMPLE_ORDER.entries()) {
    const best = bestSource(sources, kind);
    const kept = previous?.[index];
    if (!best && kept === undefined) {
      throw new Error(`Thiếu mẫu ${kind} và chưa có mẫu cũ để giữ; không ghi.`);
    }

    const sample = best ? sampleOf(best, kind) : String(kept);
    const sourceId = best ? best.id : null;

    samples.push(sample);
    sourceIds.push(sourceId);
  }
  const total = samples.reduce((sum, item) => sum + countWords(item), 0);
  if (total > RIVAL_SAMPLE_WORD_TOTAL) {
    throw new Error(`Tổng mẫu ${total} từ vượt trần ${RIVAL_SAMPLE_WORD_TOTAL}.`);
  }

  return { list: samples, sourceIds };
}

/** Thêm bản mới nhất vào đầu lịch sử, giữ RIVAL_SAMPLE_HISTORY_LIMIT bản. */
export function pushSampleHistory(history: readonly RivalSampleHistoryEntry[], entry: RivalSampleHistoryEntry): RivalSampleHistoryEntry[] {
  return [entry, ...history].slice(0, RIVAL_SAMPLE_HISTORY_LIMIT);
}

/** Lấy bản gần nhất để hoàn tác; lịch sử rỗng trả null. */
export function popSampleHistory(history: readonly RivalSampleHistoryEntry[]): RivalSampleUndo | null {
  const [latest, ...remaining] = history;
  if (!latest) {
    return null;
  }

  return { restored: latest.list, remaining };
}
