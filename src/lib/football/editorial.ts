import { z } from "zod";
import { MAX_PICKS, MIN_QUOTE_WORDS } from "./constants/editorial.constant";
import { classifyPick } from "./editorial-labels";
import { arrangePicks } from "./editorial-order";
import { articleText, normalizeQuote, normalizeQuoteText } from "./editorial-text";
import { FootballRegion } from "./enums/FootballRegion.enum";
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
      region: z.enum(FootballRegion),
      court: z.boolean(),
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
  region: FootballRegion;
  court: boolean;
  unconfirmed: boolean;
  downgraded: boolean;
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

function restates({ quote, title }: { quote: string; title: string }): boolean {
  const claimed = normalizeQuote(quote).toLowerCase();
  const told = normalizeQuote(title).toLowerCase();

  return told.includes(claimed) || claimed.includes(told);
}

function repeatsEarlier({ pick, stories }: SupportedPick): boolean {
  const earlierTitles = stories.flatMap((story) => (story.earlier ? [story.earlier.title] : []));
  if (earlierTitles.length === 0) {
    return false;
  }

  const { state, quote } = pick.novelty;
  const echoed = earlierTitles.some((title) => restates({ quote, title }));
  const fresh = state === NoveltyState.NEW && quoteFound({ claim: pick.novelty, stories });

  return !fresh || echoed;
}

function toPick({ pick, stories }: SupportedPick): FootballPick {
  const storyIds = stories.map((story) => story.id);
  const allOutlets = stories.flatMap((story) => story.outlets);
  const outlets = [...new Set(allOutlets)];
  const evidence = pick.evidence.filter((claim) => quoteFound({ claim, stories }));
  const articleTitles = stories.flatMap((story) => story.articles.map((article) => article.title));
  const labels = classifyPick({
    transfer: pick.transfer.state,
    transferQuote: pick.transfer.quote,
    transferProven: quoteFound({ claim: pick.transfer, stories }),
    sensitivity: pick.sensitivity.level,
    sensitivityProven: quoteFound({ claim: pick.sensitivity, stories }),
    titles: [...stories.map((story) => story.title), ...articleTitles],
    quotes: [pick.transfer.quote, ...evidence.map((claim) => claim.quote)],
  });
  const court = labels.court || pick.court;
  const [id] = storyIds;

  return { id, storyIds, stories, headline: pick.headline.trim(), outlets, evidence, region: pick.region, ...labels, court };
}

function refusalOf({ pick, stories }: SupportedPick): string | null {
  if (stories.length === 0) {
    return "mã tin lạ, đã dùng hoặc không còn dẫn chứng khớp";
  }

  return repeatsEarlier({ pick, stories }) ? "không chứng minh được có gì mới so với bản trước" : null;
}

/**
 * Đối chiếu từng quyết định của lượt biên tập với bài thật rồi sắp thứ tự phát: mã lạ, câu trích bịa hoặc
 * sai bài, tin lặp không có gì mới đều bị loại; nhãn không được dẫn chứng thì bị hạ.
 */
export function reviewEditorial({ answer, stories }: { answer: EditorialAnswer; stories: FootballStory[] }): {
  picks: FootballPick[];
  rejected: RejectedPick[];
} {
  const entries = stories.map((story) => [story.id, story] as const);
  const pool = new Map(entries);
  const accepted: FootballPick[] = [];
  const refused: RejectedPick[] = [];
  for (const pick of answer.picks) {
    const supported = supportedStories({ pick, pool });
    const reason = refusalOf({ pick, stories: supported });
    if (reason) {
      refused.push({ storyIds: pick.storyIds, reason });
      continue;
    }

    accepted.push(toPick({ pick, stories: supported }));
    supported.forEach((story) => pool.delete(story.id));
  }

  const arranged = arrangePicks(accepted);
  const picks = arranged.picks.slice(0, MAX_PICKS);
  const overflow = arranged.picks.slice(MAX_PICKS).map((pick) => ({ storyIds: pick.storyIds, reason: `quá trần ${MAX_PICKS} tin` }));

  return { picks, rejected: [...refused, ...arranged.rejected, ...overflow] };
}
