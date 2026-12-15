import { inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { PromptPackError } from "@/lib/prompts/errors";
import { DEFAULT_LIFE_META_PLAYBOOK_KEY, PLAYBOOK_VERSION } from "./constants/life-meta-playbook.constant";

/** Khoá tách bài học xuất bản khỏi bài học cấu trúc truyện. */
export const LIFE_META_PLAYBOOK_KEY = "life_meta_playbook_v1";
/** Sàn số sub cho kênh mới công khai số đăng ký. */
const SUBSCRIBER_FLOOR = 100;
/** Một ngày UTC tính bằng mili giây. */
const DAY_MS = 86_400_000;
/** Số ký tự phần ngày trong thời điểm ISO. */
const DATE_LENGTH = 10;
/** Ba đối thủ được đưa vào prompt cho từng truyện. */
const EXAMPLE_COUNT = 3;
/** Số dòng mở đầu giữ cho mỗi ví dụ. */
const DESCRIPTION_LINES = 2;
/** Số ký tự tối đa của một quy tắc trong bản học. */
const MAX_RULE_LENGTH = 1200;
/** Số cụm khán giả tối đa model có thể đề xuất. */
const MAX_AUDIENCE_TAGS = 20;
/** Tình tiết trùng trong tiêu đề nặng điểm hơn trong mô tả. */
const TITLE_WEIGHT = 2;

/** Quy tắc mà model phân tích phải tổng hợp từ dữ liệu đối thủ. */
export const lifeMetaRulesSchema = z.object({
  titleRules: z.string().trim().min(1).max(MAX_RULE_LENGTH),
  descriptionRules: z.string().trim().min(1).max(MAX_RULE_LENGTH),
  audienceTags: z.array(z.string().trim().min(1)).nonempty().max(MAX_AUDIENCE_TAGS),
  thumbnailRules: z.string().trim().min(1).max(MAX_RULE_LENGTH),
});
/** Phần ví dụ công khai được cung cấp cho model viết metadata. */
const exampleSchema = z.object({ id: z.string().regex(/^[\w-]{11}$/).optional(), channel: z.string().optional(), title: z.string().min(1), description: z.string() });
/** Kiểm phiên bản, quy tắc và cỡ mẫu khi đọc DB. */
export const lifeMetaPlaybookSchema = lifeMetaRulesSchema.extend({ version: z.literal(PLAYBOOK_VERSION), examples: z.array(exampleSchema).min(EXAMPLE_COUNT) });

/** Giao diện bản học dùng khi viết tiêu đề, mô tả và prompt ảnh. */
export type LifeMetaPlaybook = z.infer<typeof lifeMetaPlaybookSchema>;

/** Số liệu view và sub cùng thời điểm quan sát video. */
type RivalObservation = {
  /** Tổng lượt xem lúc thu. */
  views: number;
  /** Số người đăng ký công khai lúc thu. */
  subscribers: number | null;
  /** Ngày phát hành theo UTC. */
  uploadedOn: string;
  /** Thời điểm đọc số liệu của video. */
  observedAt: string;
};

/** Số sub ẩn để trống tỷ lệ. Mọi mẫu số thời gian đều tính cùng mốc UTC lúc thu. */
export function rivalPerformance({ views, subscribers, uploadedOn, observedAt }: RivalObservation) {
  const observationDay = observedAt.slice(0, DATE_LENGTH);
  const ageDays = (Date.parse(observationDay) - Date.parse(uploadedOn)) / DAY_MS;
  if (!Number.isFinite(ageDays) || ageDays < 0) {
    throw new Error("Ngày đăng không hợp lệ tại thời điểm thu metadata.");
  }

  const breakoutRatio = subscribers === null ? null : views / Math.max(subscribers, SUBSCRIBER_FLOOR);
  const viewsPerDay = views / Math.max(1, ageDays);

  return { breakoutRatio, viewsPerDay };
}

/** Bản học và đề tài dùng để tìm ví dụ cho truyện hiện tại. */
type ExampleSelection = {
  /** Bản học đang áp dụng. */
  playbook: LifeMetaPlaybook;
  /** Đề tài hoặc tóm tắt truyện. */
  topic: string;
};

/** Tách từ có dấu để chấm độ trùng giữa đề tài và metadata nguồn. */
function terms(text: string): Set<string> {
  const words = text.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words);
}

/** Ưu tiên tình tiết trong tiêu đề, hoà điểm giữ thứ tự vượt trội của nguồn. */
export function nearestLifeMetaExamples({ playbook, topic }: ExampleSelection) {
  const topicWords = terms(topic);
  const overlap = (text: string) => [...terms(text)].filter(word => topicWords.has(word)).length;
  const scoreExample = ({ title, description }: z.infer<typeof exampleSchema>) => {
    const opening = description.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, DESCRIPTION_LINES).join("\n");
    const score = TITLE_WEIGHT * overlap(title) + overlap(opening);

    return { score, example: { title, description: opening } };
  };
  const ranked = playbook.examples.map(scoreExample);
  const nearest = ranked.sort((left, right) => right.score - left.score).slice(0, EXAMPLE_COUNT).map(row => row.example);

  return nearest;
}

/** Chọn quy tắc cho video và giữ các tag dự phòng khi bản học có ít cụm khán giả. */
export async function loadLifeMetaPlaybookSettings() {
  const keys = [LIFE_META_PLAYBOOK_KEY, DEFAULT_LIFE_META_PLAYBOOK_KEY];
  const rows = await db().select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(inArray(appSettings.key, keys));
  const learned = rows.find(row => row.key === LIFE_META_PLAYBOOK_KEY);
  const seeded = rows.find(row => row.key === DEFAULT_LIFE_META_PLAYBOOK_KEY);
  const selected = learned ?? seeded;
  if (!selected) {
    throw new PromptPackError(`Thiếu playbook metadata truyện đời trong app_settings (${DEFAULT_LIFE_META_PLAYBOOK_KEY}). Chạy pnpm prompts:seed rồi thử lại video.`, { missing: [DEFAULT_LIFE_META_PLAYBOOK_KEY] });
  }

  const playbook = lifeMetaPlaybookSchema.parse(selected.value);
  const fallback = learned && seeded ? lifeMetaPlaybookSchema.safeParse(seeded.value) : undefined;
  if (fallback && !fallback.success) {
    throw new PromptPackError(`Playbook metadata sai schema (${DEFAULT_LIFE_META_PLAYBOOK_KEY}). Chạy pnpm prompts:seed để cập nhật.`, { invalid: [DEFAULT_LIFE_META_PLAYBOOK_KEY] });
  }

  const fallbackAudienceTags = fallback?.data.audienceTags ?? [];

  return { playbook, fallbackAudienceTags };
}

/** Bản học ưu tiên dùng cho ảnh và phân tích, chỉ đọc khi thao tác cần metadata. */
export async function getLifeMetaPlaybook(): Promise<LifeMetaPlaybook> {
  const { playbook } = await loadLifeMetaPlaybookSettings();

  return playbook;
}
