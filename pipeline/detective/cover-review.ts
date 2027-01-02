import { z } from "zod";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { DetectivePromptKey } from "@/lib/prompts/enums/DetectivePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import type { Cast } from "./cast";
import type { EpisodeCopy } from "./episode-copy";

const REVIEW_JOB = "fact-check";
const REVIEW_TOKENS = 4000;
const PLACE_NAMES = { tieuDe: "tiêu đề", chuBia: "chữ lớn trên bìa", nhan: "nhãn đỏ", hinh: "hình trên bìa" } as const;

/** AI phải ghi điều người xem tin và điều kịch bản nói trước khi kết luận; hỏi thẳng "có lỗi không" thì nó bỏ lọt. */
const findingSchema = z.object({ nguoiXemTin: z.string().min(1), kichBanNoi: z.string().min(1), khop: z.boolean(), loLoiGiai: z.boolean(), sua: z.string() });
const reviewSchema = z.object({ tieuDe: findingSchema, chuBia: findingSchema, nhan: findingSchema, hinh: findingSchema });

/** Thứ cần để đối chiếu ảnh bìa và tiêu đề với truyện. */
export interface CoverReviewRequest {
  /** Bộ định tuyến AI. */
  ai: RoutedTextProvider;
  /** Kịch bản đã duyệt. */
  script: string;
  /** Danh sách đoạn đã đánh số. */
  sections: string;
  /** Dàn vai của tập. */
  cast: Cast;
  /** Bộ chữ cần đối chiếu. */
  copy: EpisodeCopy;
}

type Finding = z.infer<typeof findingSchema>;

/** Bóng đen thì người xem không nhận ra là ai, nên phải nói rõ để lượt soát không báo lộ nhầm. */
function describePicture({ nguoi, deDoa }: EpisodeCopy["bia"], cast: Cast): string {
  const nameOf = (key: string) => cast[key]?.ta ?? key;
  const hero = `${nameOf(nguoi.ai)}, vẻ mặt "${nguoi.cam}"`;
  const threat = deDoa.kieu === "bong" ? `một bóng đen mắt đỏ không rõ mặt (vẽ theo dáng của: ${nameOf(deDoa.ma)})` : `đồ vật "${deDoa.ma}"`;

  return `${hero}, đối mặt ${threat}`;
}

function problemLine(place: string, { nguoiXemTin, kichBanNoi, loLoiGiai, sua }: Finding): string {
  const spoiler = loLoiGiai ? "lộ lời giải, " : "";

  return `${place}: ${spoiler}người xem sẽ tin "${nguoiXemTin}"; kịch bản nói: ${kichBanNoi}.${sua}`;
}

/**
 * Nhờ một lượt AI riêng đối chiếu tiêu đề và ảnh bìa với nhau và với kịch bản.
 * @param request - AI, kịch bản, đoạn, dàn vai và bộ chữ
 * @returns các chỗ sai để lượt viết sau sửa, rỗng khi khớp
 */
export async function reviewCover({ ai, script, sections, cast, copy }: CoverReviewRequest): Promise<string[]> {
  const { tieuDe, bia } = copy;
  const picture = describePicture(bia, cast);
  const answer = `Tiêu đề: ${tieuDe}\nChữ lớn trên bìa: ${bia.chu}\nNhãn đỏ: ${bia.nhan}\nHình: ${picture}`;
  const system = promptText(DetectivePromptKey.System);
  const prompt = promptText(DetectivePromptKey.CoverReview, { answer, sections, script });
  const review = await ai.generateJson({ job: REVIEW_JOB, sensitivePrompt: true, maxOutputTokens: REVIEW_TOKENS, schema: reviewSchema, system, prompt });
  const places = Object.keys(PLACE_NAMES) as (keyof typeof PLACE_NAMES)[];
  const wrongPlaces = places.filter((place) => !review[place].khop || review[place].loLoiGiai);

  return wrongPlaces.map((place) => problemLine(PLACE_NAMES[place], review[place]));
}
