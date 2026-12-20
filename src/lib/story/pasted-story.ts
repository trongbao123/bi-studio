import { z } from "zod";
import {
  PASTED_CONTENT_ERROR, PASTED_EMPTY_ERROR, PASTED_JSON_ERROR, PASTED_JSON_CLOSE, PASTED_JSON_FENCE, PASTED_JSON_OPEN, PASTED_LINE_BREAK, PASTED_STORY_KEY,
} from "./constants/pasted-story.constant";

/** Truyện chủ kênh dán từ web AI, đã chuẩn hoá. */
export interface PastedStory {
  /** Tên truyện web AI trả kèm; vắng khi dán chữ thường hoặc tên rỗng. */
  title?: string;
  /** Nội dung truyện, xuống dòng `\n`. */
  content: string;
}

/** Hình JSON web AI được dặn trả về. */
const pastedJsonSchema = z.object({
  /** Tên truyện tuỳ chọn. */
  title: z.string().optional(),
  /** Nội dung truyện theo khuôn chính. */
  content: z.string().optional(),
  /** Tên trường thay thế một số web AI dùng. */
  story: z.string().optional(),
});

/**
 * Đổi xuống dòng về `\n` và bỏ khoảng trắng hai đầu.
 * @param text - chuỗi gốc
 * @returns chuỗi đã chuẩn hoá
 */
function normalizeStoryText(text: string): string {
  const unified = text.replace(PASTED_LINE_BREAK, "\n");

  return unified.trim();
}

/**
 * Lấy phần JSON: trong khối ```json nếu có, không thì cả chuỗi.
 * @param paste - chuỗi đã bỏ khoảng trắng hai đầu
 * @returns chuỗi JSON nếu chuỗi dán là JSON, không thì undefined
 */
function jsonPartOf(paste: string): string | undefined {
  const fenced = PASTED_JSON_FENCE.exec(paste)?.[1]?.trim();
  if (fenced?.startsWith(PASTED_JSON_OPEN)) {
    return fenced;
  }

  if (paste.startsWith(PASTED_JSON_OPEN)) {
    return paste;
  }

  return embeddedJsonOf(paste);
}

/**
 * JSON truyện nằm giữa chữ chép từ trang web (nhãn "json", "Copy code"…): cắt từ `{` đầu tới `}` cuối.
 * @param paste - chuỗi dán
 * @returns đoạn JSON nếu chuỗi có khoá content/story, không thì undefined
 */
function embeddedJsonOf(paste: string): string | undefined {
  const start = paste.indexOf(PASTED_JSON_OPEN);
  const end = paste.lastIndexOf(PASTED_JSON_CLOSE);
  const hasStoryKey = PASTED_STORY_KEY.test(paste);
  const isEmbedded = hasStoryKey && start >= 0 && end > start;
  if (!isEmbedded) {
    return undefined;
  }

  const embedded = paste.slice(start, end + 1);

  return embedded;
}

/**
 * Nội dung truyện: ưu tiên `content` (khuôn prompt dặn), rồi `story` (tên web AI hay tự đặt).
 * @param fields - trường JSON đã kiểm kiểu
 * @returns nội dung chưa chuẩn hoá, rỗng nếu thiếu cả hai
 */
function storyBodyOf(fields: z.infer<typeof pastedJsonSchema>): string {
  const preferred = fields.content ?? fields.story;

  return preferred ?? "";
}

/**
 * Đọc JSON truyện; hỏng hoặc thiếu nội dung thì ném lỗi tiếng Việt.
 * @param json - chuỗi JSON
 * @returns truyện đã chuẩn hoá
 */
function storyFromJson(json: string): PastedStory {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (error) {
    throw new Error(PASTED_JSON_ERROR, { cause: error });
  }

  const parsed = pastedJsonSchema.safeParse(raw);
  const fields = parsed.success ? parsed.data : {};
  const content = normalizeStoryText(storyBodyOf(fields));
  if (!content) {
    throw new Error(PASTED_CONTENT_ERROR);
  }

  const title = fields.title?.trim();

  return title ? { title, content } : { content };
}

/**
 * Đọc chuỗi chủ kênh dán: JSON (kể cả bọc ```json) hoặc chữ thường.
 * @param paste - nguyên văn ô dán
 * @returns truyện đã chuẩn hoá
 */
export function parsePastedStory(paste: string): PastedStory {
  const trimmed = paste.trim();
  if (!trimmed) {
    throw new Error(PASTED_EMPTY_ERROR);
  }

  const json = jsonPartOf(trimmed);
  if (json) {
    return storyFromJson(json);
  }

  const content = normalizeStoryText(trimmed);

  return { content };
}
