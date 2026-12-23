import { NAME_STOPWORDS } from "./constants/news-keywords.constant";
import { HEDGE_WORDS } from "./constants/script.constant";
import type { FootballPick } from "./editorial";
import { TransferState } from "./enums/TransferState.enum";
import { wordPattern } from "./feed-text";
import { stripTeamNames } from "./teams";

const PROPER_NAME = /(?<![\p{L}\p{N}])\p{Lu}[\p{L}'’-]{2,}/gu;
const LEADING_ARTICLE = /^the\s+/i;
const HEDGE = wordPattern(HEDGE_WORDS);

/** Câu (hay tiêu đề) có lời dè dặt. */
export function hedged(sentence: string): boolean {
  return HEDGE.test(sentence);
}

/** Tiêu đề, tít và mở đầu chỉ phải dè dặt với tin đồn, chữ đang đồn đoán, hoặc khẳng định của AI đã bị code hạ. */
export function needsHedge({ unconfirmed, downgraded, transfer }: FootballPick): boolean {
  return unconfirmed || downgraded || transfer === TransferState.RUMOUR;
}

function properNames(pick: FootballPick): Set<string> {
  const titles = [pick.headline, ...pick.stories.map((story) => story.title)];
  const words = titles.flatMap((title) => stripTeamNames(title).match(PROPER_NAME) ?? []);
  const names = words.filter((word) => !NAME_STOPWORDS.includes(word.toLowerCase()));

  return new Set(names);
}

/** Câu có nhắc riêng tin này: chứa một tên riêng không tin nào khác có. */
export function mentionsPick({ sentence, pick, picks }: { sentence: string; pick: FootballPick; picks: FootballPick[] }): boolean {
  const others = picks.filter((other) => other.id !== pick.id);
  const otherNames = others.flatMap((other) => [...properNames(other)]);
  const shared = new Set(otherNames);
  const own = [...properNames(pick)].filter((name) => !shared.has(name));
  const spoken = new Set(sentence.match(PROPER_NAME) ?? []);

  return own.some((name) => spoken.has(name));
}

function attributionPattern(outlet: string): RegExp {
  const name = outlet.replace(LEADING_ARTICLE, "");
  const source = `(?<!\\p{L})(?:[Tt]heo|[Bb]áo|[Tt]ờ)\\s+(?:(?:báo|tờ)\\s+)?(?:The\\s+)?${name}(?!\\p{L})`;

  return new RegExp(source, "u");
}

/** Chữ có cụm "theo/báo/tờ + tên báo" đúng chữ hoa. */
export function attributed({ text, outlets }: { text: string; outlets: string[] }): boolean {
  return outlets.some((outlet) => attributionPattern(outlet).test(text));
}
