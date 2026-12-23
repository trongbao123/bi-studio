import { z } from "zod";
import { MAX_PICKS, MIN_QUOTE_WORDS } from "./constants/editorial.constant";
import { articleText, normalizeQuote, normalizeQuoteText } from "./editorial-text";
import { NoveltyState } from "./enums/NoveltyState.enum";
import { SensitivityLevel } from "./enums/SensitivityLevel.enum";
import { TransferState } from "./enums/TransferState.enum";
import type { FootballStory } from "./stories";

const quoteShape = { articleId: z.string(), quote: z.string() };

/** Khuôn JSON của lượt biên tập; thứ tự `picks` là thứ tự phát. */
export const editorialSchema = z.object({
  picks: z.array(
    z.object({
      storyIds: z.array(z.string()).min(1),
      headline: z.string(),
      evidence: z.array(z.object(quoteShape)),
      transfer: z.object({ state: z.enum(TransferState), ...quoteShape }),
      novelty: z.object({ state: z.enum(NoveltyState), ...quoteShape }),
      sensitivity: z.object({ level: z.enum(SensitivityLevel), ...quoteShape }),
    }),
  ),
  skipped: z.array(z.object({ storyId: z.string(), reason: z.string(), ...quoteShape })),
});

/** Trả lời của lượt biên tập. */
export type EditorialAnswer = z.infer<typeof editorialSchema>;

type AiPick = EditorialAnswer["picks"][number];

interface SupportedPick {
  pick: AiPick;
  stories: FootballStory[];
}

/** Câu trích của một bài. */
export interface EvidenceQuote {
  articleId: string;
  quote: string;
}

/** Một tin được phát, đã qua kiểm dẫn chứng. */
export interface FootballPick {
  id: string;
  storyIds: string[];
  stories: FootballStory[];
  headline: string;
  outlets: string[];
  transfer: TransferState;
  sensitivity: SensitivityLevel;
  evidence: EvidenceQuote[];
  notes: string[];
}

/** Quyết định bị code loại. */
export interface RejectedPick {
  storyIds: string[];
  reason: string;
}

function quoteFound({ claim, stories }: { claim: EvidenceQuote; stories: FootballStory[] }): boolean {
  const articles = stories.flatMap((story) => story.articles);
  const article = articles.find((candidate) => candidate.id === claim.articleId);
  const quote = normalizeQuote(claim.quote);
  const longEnough = quote.split(" ").length >= MIN_QUOTE_WORDS;
  if (!article || !longEnough) {
    return false;
  }

  const source = normalizeQuoteText(articleText(article));

  return source.includes(quote);
}

function supportedStories({ pick, pool }: { pick: AiPick; pool: Map<string, FootballStory> }): FootballStory[] {
  const claimedIds = [...new Set(pick.storyIds)];
  const claimed = claimedIds.map((id) => pool.get(id)).filter((story) => story !== undefined);
  const proven = (story: FootballStory) => pick.evidence.some((claim) => quoteFound({ claim, stories: [story] }));

  return claimed.filter(proven);
}

function verifiedTransfer({ pick, stories }: SupportedPick): { transfer: TransferState; notes: string[] } {
  const { state } = pick.transfer;
  if (quoteFound({ claim: pick.transfer, stories })) {
    return { transfer: state, notes: [] };
  }

  return { transfer: TransferState.UNCLEAR, notes: [`phân loại "${state}" không có câu trích khớp, hạ thành chưa rõ`] };
}

function verifiedSensitivity({ pick, stories }: SupportedPick): { sensitivity: SensitivityLevel; notes: string[] } {
  const { level } = pick.sensitivity;
  const proven = quoteFound({ claim: pick.sensitivity, stories });
  if (proven || level !== SensitivityLevel.NORMAL) {
    return { sensitivity: level, notes: [] };
  }

  return { sensitivity: SensitivityLevel.SENSITIVE, notes: ["mức nhạy cảm không có câu trích khớp, coi là nhạy cảm"] };
}

function repeatsEarlier({ pick, stories }: SupportedPick): boolean {
  if (stories.every((story) => !story.earlier)) {
    return false;
  }

  const fresh = pick.novelty.state === NoveltyState.NEW && quoteFound({ claim: pick.novelty, stories });

  return !fresh;
}

function toPick({ pick, stories }: SupportedPick): FootballPick {
  const { transfer, notes: transferNotes } = verifiedTransfer({ pick, stories });
  const { sensitivity, notes: sensitivityNotes } = verifiedSensitivity({ pick, stories });
  const storyIds = stories.map((story) => story.id);
  const allOutlets = stories.flatMap((story) => story.outlets);
  const outlets = [...new Set(allOutlets)];
  const evidence = pick.evidence.filter((claim) => quoteFound({ claim, stories }));
  const notes = [...transferNotes, ...sensitivityNotes];
  const [id] = storyIds;

  return { id, storyIds, stories, headline: pick.headline, outlets, transfer, sensitivity, evidence, notes };
}

function refusalOf({ pick, stories, accepted }: SupportedPick & { accepted: number }): string | null {
  if (stories.length === 0) {
    return "mã tin lạ, đã dùng hoặc không còn dẫn chứng khớp";
  }
  if (repeatsEarlier({ pick, stories })) {
    return "không chứng minh được có gì mới so với bản trước";
  }

  return accepted >= MAX_PICKS ? `quá trần ${MAX_PICKS} tin` : null;
}

/**
 * Đối chiếu từng quyết định của lượt biên tập với bài thật: mã lạ, câu trích bịa hoặc sai bài,
 * tin lặp không có gì mới đều bị loại hay hạ mức.
 */
export function reviewEditorial({ answer, stories }: { answer: EditorialAnswer; stories: FootballStory[] }): {
  picks: FootballPick[];
  rejected: RejectedPick[];
} {
  const entries = stories.map((story) => [story.id, story] as const);
  const pool = new Map(entries);
  const picks: FootballPick[] = [];
  const rejected: RejectedPick[] = [];
  for (const pick of answer.picks) {
    const supported = supportedStories({ pick, pool });
    const reason = refusalOf({ pick, stories: supported, accepted: picks.length });
    if (reason) {
      rejected.push({ storyIds: pick.storyIds, reason });
      continue;
    }

    picks.push(toPick({ pick, stories: supported }));
    supported.forEach((story) => pool.delete(story.id));
  }

  return { picks, rejected };
}
