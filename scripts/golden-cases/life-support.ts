import { z } from "zod";
import * as anti from "@/lib/story/life-anti-template";
import * as architect from "@/lib/story/life-plot-options";
import * as audience from "@/lib/story/life-audience";
import * as bible from "@/lib/story/life-bible";
import * as core from "@/lib/story/life";
import * as direction from "@/lib/story/life-direction";
import * as director from "@/lib/story/life-director";
import * as doctor from "@/lib/story/life-doctor";
import * as motif from "@/lib/story/life-motif";
import * as outlineDoctor from "@/lib/story/life-outline-doctor";
import * as promise from "@/lib/story/life-promise";
import * as reference from "@/lib/story/life-reference";
import * as referenceLesson from "@/lib/story/life-reference-lesson";
import * as revision from "@/lib/story/life-doctor-revision";
import * as rotation from "@/lib/story/life-rotation";
import { CLIMAX_LINE_LABEL, GROUP_LINE_LABEL } from "@/lib/story/life-rotation";
import * as teaser from "@/lib/story/life-teaser";
import * as teaserStep from "@/lib/story/life-teaser-step";
import * as thumb from "@/lib/story/life-thumb";
import * as title from "@/lib/story/life-title";

/** Một module để đọc giá trị theo tên (bản cũ là hằng, bản mới là hàm). */
type ModuleBag = Record<string, unknown>;

/** Hàm bất kỳ gọi theo tên. */
type AnyFn = (...args: unknown[]) => unknown;

/** Lấy giá trị theo tên hằng cũ; nếu đã thành hàm thì gọi hàm mới (cùng một file golden chạy được ở cả hai phiên bản). */
export function legacy<T>(bag: object, constName: string, fnName: string): T {
  const record = bag as ModuleBag;
  const fn = record[fnName];
  if (typeof fn === "function") return (fn as AnyFn)() as T;

  return record[constName] as T;
}

/** Gọi hàm theo tên với tham số. */
export function call<T>(bag: object, name: string, ...args: unknown[]): T {
  const fn = (bag as ModuleBag)[name] as AnyFn;
  const result = fn(...args) as T;

  return result;
}

/** Tên cũ/mới của hằng/hàm cơ chế cao trào. */
export const CLIMAX_NAMES = ["LIFE_CLIMAX_MECHANISMS", "lifeClimaxMechanisms"] as const;
/** Tên cũ/mới của hằng/hàm nhóm nội dung. */
export const GROUP_NAMES = ["LIFE_CONTENT_GROUPS", "lifeContentGroups"] as const;
/** Tên hàm dựng system prompt Writer. */
export const WRITER_SYSTEM_FN = "lifeWriterSystem";
/** Tên hàm dựng nhiệm vụ viết tiếp. */
export const CONTINUE_TASK_FN = "lifeContinueTask";
/** Tên hàm dựng prompt dàn ý. */
export const OUTLINE_PROMPT_FN = "lifeOutlinePrompt";
/** Tên hàm dựng prompt viết truyện. */
export const CHAPTER_PROMPT_FN = "lifeChapterPrompt";
/** Hồ sơ truyện giả dạng chữ. */
export const BIBLE_TEXT = "Hồ sơ thử";
/** Số kiểu kết lấy mẫu (một vòng xoay). */
export const ENDING_SAMPLES = 5;
/** Số mô-típ/nhóm xoay vòng trong ca tham khảo. */
export const CLIMAX_CYCLE = 3;
/** Chu kỳ ghi chú thiếu phút xung đột. */
export const MISSING_CONFLICT_EVERY = 5;
/** Phần trăm thoại cơ sở của phân tích giả. */
export const BASE_DIALOGUE_PERCENT = 20;
/** Mốc phút leo thang cố định của phân tích giả. */
export const FIXED_ESCALATIONS = [1, 2];
/** Số phân tích giả. */
export const ANALYSIS_COUNT = 12;
/** Số truyện trước có dàn ý thẻ trong ca xoay vòng. */
export const PREVIOUS_COUNT = 3;

/** Cụm cấm của chuyện đời (cả hai phiên bản mã). */
export function bannedPhrases(): string[] {
  return legacy<string[]>(anti, "LIFE_BANNED_PHRASES", "lifeBannedPhrases");
}

/** Cụm sến của chuyện đời (cả hai phiên bản mã). */
export function clichePhrases(): string[] {
  return legacy<string[]>(anti, "LIFE_CLICHE_PHRASES", "lifeClichePhrases");
}

/** Cụm cấm chỉ ở mở đầu (cả hai phiên bản mã). */
export function openingBannedPhrases(): string[] {
  return legacy<string[]>(anti, "LIFE_OPENING_BANNED_PHRASES", "lifeOpeningBannedPhrases");
}

/** Đồ vật dùng quá nhiều (cả hai phiên bản mã). */
export function overusedObjects(): string[] {
  return legacy<string[]>(anti, "LIFE_OVERUSED_OBJECTS", "lifeOverusedObjects");
}

/** Cơ chế cao trào (cả hai phiên bản mã). */
export function climaxItems(): { label: string }[] {
  const items = legacy<{ label: string }[]>(direction, ...CLIMAX_NAMES);

  return items;
}

/** Nhóm nội dung (cả hai phiên bản mã). */
export function groupItems(): { label: string }[] {
  const items = legacy<{ label: string }[]>(direction, ...GROUP_NAMES);

  return items;
}

/** JSON của giá trị đọc theo tên hằng cũ hoặc hàm mới. */
export function legacyJson(bag: object, constName: string, fnName: string): string {
  const text = JSON.stringify(legacy<unknown>(bag, constName, fnName));

  return text;
}

/** Nhiều dòng của danh sách đọc theo tên hằng cũ hoặc hàm mới. */
export function legacyLines(bag: object, constName: string, fnName: string): string {
  const text = legacy<string[]>(bag, constName, fnName).join("\n");

  return text;
}

/** JSON của kết quả gọi hàm theo tên. */
export function callJson(bag: object, name: string, ...args: unknown[]): string {
  const value = call<unknown>(bag, name, ...args);
  const text = JSON.stringify(value);

  return text;
}

/** Nhiều dòng của kết quả (mảng chuỗi) gọi hàm theo tên. */
export function callLines(bag: object, name: string, ...args: unknown[]): string {
  const text = call<string[]>(bag, name, ...args).join("\n");

  return text;
}

/** Ghép danh sách thành chuỗi nhiều dòng. */
export function lines(items: readonly string[]): string {
  return items.join("\n");
}

/** Chuỗi JSON ổn định của một giá trị. */
export function json(value: unknown): string {
  return JSON.stringify(value);
}

/** JSON schema của một schema zod (hoặc hàm dựng schema ở bản mới). */
export function schemaJson(bag: object, name: string): string {
  const record = bag as ModuleBag;
  const member = record[name];
  const schema = typeof member === "function" ? (member as AnyFn)() : member;

  return json(z.toJSONSchema(schema as z.ZodType));
}

/** Số từ mục tiêu của truyện 60 phút. */
export const SHORT_TARGET = 11000;
/** Số từ mục tiêu của truyện 90 phút. */
export const LONG_TARGET = 17000;
/** Số từ đã viết ở lượt giữa truyện. */
export const WRITTEN_MIDDLE = 5000;
/** Số từ đã viết ở lượt cuối truyện. */
export const WRITTEN_FINAL = 15000;
/** Số truyện nghĩ trong ca dàn ý rỗng. */
export const COUNT_FEW = 3;
/** Số truyện nghĩ trong ca dàn ý đầy đủ. */
export const COUNT_MANY = 4;
/** Số cảnh mục tiêu của đạo diễn. */
export const TARGET_SCENES = 12;
/** Lượt xem cơ sở của video giả. */
export const BASE_VIEWS = 1000;
/** Số video giả trong ca khán giả. */
export const VIDEO_COUNT = 6;
/** Năm của ngày giả. */
export const FIXED_YEAR = 2026;
/** Tháng 11 (0-based 10). */
export const NOVEMBER = 10;
/** Tháng 12 (0-based 11). */
export const DECEMBER = 11;
/** Ngày cố định của bản chụp. */
export const SNAPSHOT_DAY = 14;

/** Thời điểm cố định của bản chụp khán giả. */
export const SNAPSHOT_DATE = new Date(Date.UTC(FIXED_YEAR, DECEMBER, SNAPSHOT_DAY));

/** Series giả. */
export const SERIES = { title: "Kênh thử", bible: "Định hướng thử của kênh", style: "", targetWords: SHORT_TARGET, genre: "Chuyện đời" } as never;
/** Chương giả có dòng lời hứa và chữ thumbnail. */
export const CHAPTER = { number: 3, title: "Tiêu đề thử nghiệm", outline: "- ý một\nNgười kể: xưng tôi\nLời hứa: một cảnh thử\nChữ thumbnail: MẸ ĐUỔI DÂU" } as never;
/** Truyện cũ giả để tránh lặp. */
export const AVOID = {
  stories: [
    { title: "A", objects: ["cuốn sổ"], opening: "Cánh cổng sập lại sau lưng tôi.", motifs: ["hop", "giau"] },
    { title: "B", objects: ["lá thư"], opening: "Tiếng chuông reo giữa bữa cơm.", motifs: ["hop", "giau"] },
    { title: "C", objects: ["cuốn sổ"], opening: "Mưa tạt vào hiên nhà cũ.", motifs: ["hop", "giau"] },
  ],
};
/** Dàn ý các truyện trước mang dòng cơ chế/nhóm đọc được. */
export function previousOutlines(): string[] {
  const climax = climaxItems().map(item => item.label);
  const groups = groupItems().map(item => item.label);

  return Array.from({ length: PREVIOUS_COUNT }, (_item, index) => `Người kể: tôi\n${CLIMAX_LINE_LABEL}: ${climax[index]}\n${GROUP_LINE_LABEL}: ${groups[index]}\n- ý`);
}

/** Các truyện trước (số, tiêu đề, dàn ý có dòng thẻ) cho ca dàn ý đầy đủ. */
export function previousStories(): { number: number; title: string; outline: string }[] {
  return previousOutlines().map((outline, index) => ({ number: index + 1, title: `Truyện ${index + 1}`, outline }));
}

/** Hướng cốt truyện giả đủ trường. */
export const DIRECTION = {
  title: "Tên thử", logline: "Tiền đề thử", conflictAgent: "Người thử", motives: "Động cơ thử", protagonistGoal: "Mục tiêu thử",
  confrontations: ["một", "hai", "ba", "bốn"], protagonistAction: "Hành động thử", climax: "Cao trào thử", consequences: "Hệ quả thử", ending: "Kết thử",
  difference: "Khác thử", climaxMechanism: "phan-khang", contentGroup: "gia-dinh", tropes: [], scores: { logic: 8, depth: 7, emotion: 8, surprise: 6 },
};
/** Hồ sơ truyện giả. */
export const BIBLE = {
  characters: [{ name: "Lan", role: "mẹ", want: "a", need: "b", fear: "c", flaw: "d", past: "e", hidden: "f", moralLimit: "g", hardChoice: "h" }],
  relationships: [{ a: "Lan", b: "Hùng", nature: "mẹ con" }], timeline: [{ when: "năm đó", event: "sự kiện" }], facts: ["sự thật"],
  whoKnowsWhat: [{ character: "Lan", knows: "biết" }], secrets: [{ secret: "bí mật", holder: "Lan", revealAct: 4 }],
  clues: [{ clue: "manh mối", plantAct: 1, revealAct: 3 }], twists: [{ twist: "ngoặt", setupAct: 1, revealAct: 4 }],
  acts: [{ act: 1, goal: "mục tiêu", events: ["một", "hai"] }],
  conflict: { agent: "a", action: "b", motive: "c", benefit: "d", weakness: "e", consequence: "f", response: "g" },
  climaxMechanism: "phan-khang", contentGroup: "gia-dinh",
};
/** Đầu vào Architect giả. */
export const ARCHITECT_INPUT = { title: "Tiêu đề thử", outline: "- ý\nNgười kể: xưng tôi", number: 2, avoid: AVOID, referenceLesson: "Bản học thử" };
/** Lời hứa giả. */
export const PROMISE = { title: "Mẹ chồng và con dâu", scene: "Cảnh thử", thumbText: "MẸ ĐUỔI DÂU", roles: ["mẹ chồng", "con dâu"] };
/** Teaser, câu nối, thân giả. */
export const BODY = `Chiều ấy mẹ chồng quát con dâu giữa sân, tát một cái thật mạnh. ${"Câu đệm dài để đủ độ dài thử nghiệm. ".repeat(40)}Bỗng cuộc gọi reo lên và mọi người sững sờ.`;

