import { z } from "zod";
import type { RoutedTextProvider } from "@/lib/ai/types";
import { DetectivePromptKey } from "@/lib/prompts/enums/DetectivePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import type { Cast } from "./cast";
import type { EpisodeCopy } from "./episode-copy";

const REVIEW_JOB = "seo";
const REVIEW_TOKENS = 4000;

const reviewSchema = z.object({
  loi: z.array(z.object({ cho: z.string(), sai: z.string(), bangChung: z.string() })),
});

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

type CoverSide = EpisodeCopy["bia"]["trai"];

function describeSide({ ai, nhan }: CoverSide, cast: Cast): string {
  const person = cast[ai]?.ta ?? ai;

  return `${person}, nhãn "${nhan}"`;
}

function problemLine({ cho, sai, bangChung }: z.infer<typeof reviewSchema>["loi"][number]): string {
  return `${cho}: ${sai} (kịch bản: ${bangChung})`;
}

/**
 * Nhờ một lượt AI riêng đối chiếu tiêu đề và ảnh bìa với nhau và với kịch bản.
 * @param request - AI, kịch bản, đoạn, dàn vai và bộ chữ
 * @returns các chỗ sai để lượt viết sau sửa, rỗng khi khớp
 */
export async function reviewCover({ ai, script, sections, cast, copy }: CoverReviewRequest): Promise<string[]> {
  const { tieuDe, bia } = copy;
  const left = describeSide(bia.trai, cast);
  const right = describeSide(bia.phai, cast);
  const answer = `Tiêu đề: ${tieuDe}\nChữ lớn trên bìa: ${bia.chu}\nNửa trái: ${left}\nNửa phải: ${right}`;
  const system = promptText(DetectivePromptKey.System);
  const prompt = promptText(DetectivePromptKey.CoverReview, { answer, sections, script });
  const { loi } = await ai.generateJson({ job: REVIEW_JOB,sensitivePrompt: true, maxOutputTokens: REVIEW_TOKENS, schema: reviewSchema, system, prompt });

  return loi.map(problemLine);
}
