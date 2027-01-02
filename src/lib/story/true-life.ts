import type { VideoMeta } from "@/db/schema";
import { AI_NOTE } from "@/lib/seo-optimize";
import { FICTION_CLAIM, SOURCE_HEADING } from "./constants/true-life.constant";
import { DESCRIPTION_BYTE_LIMIT } from "./constants/visual-format.constant";

export { TRUE_LIFE_OWNER_ONLY_MESSAGE } from "./constants/true-life.constant";

/** Mô tả cần ghép nguồn. */
export interface TrueLifeDescriptionRequest {
  /** Mô tả khâu dựng đã viết. */
  description: string;
  /** Địa chỉ các bài báo đã dùng. */
  sources: readonly string[];
}

const PARAGRAPH_BREAK = "\n\n";
const TEXT_ENCODING = "utf8";
const SENTENCE_BREAK = /(?<=[.!?…])\s+/;

/**
 * Đọc công tắc máy tự viết chuyện có thật.
 * @param value - giá trị lưu trong app_settings
 * @returns true chỉ khi bật rõ ràng
 */
export function isTrueLifeWriterOn(value: unknown): boolean {
  const record = value as { enabled?: unknown } | null | undefined;

  return record?.enabled === true;
}

function capBytes({ text, limit }: { text: string; limit: number }): string {
  let size = 0;
  let capped = "";
  for (const symbol of text) {
    size += Buffer.byteLength(symbol, TEXT_ENCODING);
    if (size > limit) {
      break;
    }

    capped += symbol;
  }

  return capped.trimEnd();
}

function dropFictionClaims(line: string): string {
  const isFactual = (sentence: string) => !FICTION_CLAIM.test(sentence);
  const factual = line.split(SENTENCE_BREAK).filter(isFactual).join(" ");

  return factual;
}

/**
 * Bỏ câu nhận hư cấu, ghép ghi chú AI và danh sách nguồn, giữ trong giới hạn của YouTube. Áp nhiều lần vẫn ra một kết quả.
 * @param request - mô tả và nguồn
 * @returns mô tả của video chuyện có thật
 */
export function trueLifeDescription({ description, sources }: TrueLifeDescriptionRequest): string {
  const ownLines = new Set([AI_NOTE, SOURCE_HEADING, ...sources]);
  const lines = description.normalize("NFC").split("\n");
  const foreignLines = lines.filter((line) => !ownLines.has(line.trim()));
  const kept = foreignLines.map(dropFictionClaims).join("\n");
  const body = kept.replace(/\n{3,}/g, PARAGRAPH_BREAK).trim();
  const tail = [AI_NOTE, "", SOURCE_HEADING, ...sources].join("\n");
  const tailSize = Buffer.byteLength(`${PARAGRAPH_BREAK}${tail}`, TEXT_ENCODING);
  const cappedBody = capBytes({ text: body, limit: DESCRIPTION_BYTE_LIMIT - tailSize });
  const parts = [cappedBody, tail].filter(Boolean);
  const composed = parts.join(PARAGRAPH_BREAK);

  return composed;
}

/**
 * Mang dấu chuyện có thật sang meta vừa dựng lại và sửa mô tả theo dấu đó.
 * @param request - meta mới của lượt dựng và meta đang lưu trước lượt dựng
 * @returns meta mang dấu; giữ nguyên khi video không phải chuyện có thật
 */
export function carryTrueLifeMeta<T extends VideoMeta>({
  meta,
  priorMeta,
}: {
  meta: T;
  priorMeta: VideoMeta | null | undefined;
}): T {
  const trueLife = priorMeta?.trueLife;
  if (!trueLife) {
    return meta;
  }

  const { sources } = trueLife;
  const stored: Partial<VideoMeta> = meta;
  const priorDescription = stored.description ?? "";
  const description = trueLifeDescription({ description: priorDescription, sources });
  const marked = { ...meta, trueLife, description };
  if (meta.shortDescription) {
    marked.shortDescription = trueLifeDescription({ description: meta.shortDescription, sources });
  }

  return marked;
}
