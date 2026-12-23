import type { RoutedTextProvider } from "@/lib/ai/types";
import { EDITORIAL_MAX_CALLS, EDITORIAL_MAX_OUTPUT_TOKENS, TARGET_MIN_PICKS } from "@/lib/football/constants/editorial.constant";
import { MIN_STORIES } from "@/lib/football/constants/news.constant";
import { editorialSchema, reviewEditorial, type EditorialAnswer, type FootballPick, type RejectedPick } from "@/lib/football/editorial";
import type { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import { FootballAiStep } from "@/lib/football/enums/FootballAiStep.enum";
import { editorialPrompt } from "@/lib/football/script-prompts";
import type { FootballStory } from "@/lib/football/stories";
import type { AiGate } from "./football-script-gate";

/** Kết quả biên tập đã kiểm dẫn chứng. */
export interface EditorialOutcome {
  picks: FootballPick[];
  rejected: RejectedPick[];
  skipped: EditorialAnswer["skipped"];
}

/** Đầu vào của khâu biên tập. */
export interface EditorialRequest {
  date: string;
  edition: FootballEdition;
  stories: FootballStory[];
  ai: RoutedTextProvider;
  gate: AiGate;
}

function needsRetry({ picks, rejected }: EditorialOutcome): boolean {
  const thinned = rejected.length > 0 && picks.length < TARGET_MIN_PICKS;

  return picks.length < MIN_STORIES || thinned;
}

function retryFeedback({ picks, rejected }: EditorialOutcome): string {
  const reasons = rejected.map(({ storyIds, reason }) => `- ${storyIds.join(", ")}: ${reason}`);
  const head = `Lượt trước chỉ còn ${picks.length} tin hợp lệ. Câu trích phải chép nguyên văn từ đúng bài có mã đã nêu.`;

  return [head, ...reasons].join("\n");
}

async function askEditor({ request, feedback }: { request: EditorialRequest; feedback: string }): Promise<EditorialOutcome> {
  const { date, edition, stories, ai, gate } = request;
  const brief = editorialPrompt({ date, edition, stories, feedback });

  const job = gate.jobOf(FootballAiStep.EDITORIAL);

  await gate.enter(FootballAiStep.EDITORIAL);

  const answer = await ai.generateJson({
    ...brief,
    ...gate.cancellation,
    schema: editorialSchema,
    temperature: 0,
    job,
    maxOutputTokens: EDITORIAL_MAX_OUTPUT_TOKENS,
  });
  const reviewed = reviewEditorial({ answer, stories });

  return { ...reviewed, skipped: answer.skipped };
}

/** Chọn tin bằng AI rồi kiểm dẫn chứng; hụt tin thì hỏi lại trong trần lượt, giữ lượt được nhiều tin hơn. */
export async function selectBulletinStories(request: EditorialRequest): Promise<EditorialOutcome> {
  let best = await askEditor({ request, feedback: "" });
  for (let call = 1; call < EDITORIAL_MAX_CALLS && needsRetry(best); call += 1) {
    const feedback = retryFeedback(best);
    const next = await askEditor({ request, feedback });
    best = next.picks.length >= best.picks.length ? next : best;
  }

  return best;
}
